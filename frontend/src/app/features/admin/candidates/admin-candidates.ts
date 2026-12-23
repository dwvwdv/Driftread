import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, catchError, from, map, mergeMap, of } from 'rxjs';
import { AdminService, ReviewQueueCounts } from '../../../services/admin';
import { FeedCandidate, SourceReview, SourceReviewBatchResult } from '../../../models';
import { ObIcon } from '../../../ui/icon/icon';
import { ObLoading, ObEmpty, ObError } from '../../../ui/state/state';
import { ObPageHeader } from '../../../ui/page-header/page-header';
import { ObPaginator } from '../../../ui/paginator/paginator';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';
import { clampPage } from '../../../shared/paging';
import { RecentAdmissions } from './recent-admissions';

/**
 * Review queue for feeds the platform discovered on its own.
 *
 * Approving writes only the source record; articles are fetched later by the
 * scheduler.
 */
@Component({
  selector: 'app-admin-candidates',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    FormsModule,
    ObIcon,
    ObLoading,
    ObEmpty,
    ObError,
    ObPageHeader,
    ObPaginator,
    RecentAdmissions,
  ],
  templateUrl: './admin-candidates.html',
  styleUrl: './admin-candidates.scss',
})
export class AdminCandidates implements OnInit {
  private destroyRef = inject(DestroyRef);
  private reviewSeq = new Map<string, number>();
  private reviewRead?: Subscription;
  protected sourceReviews = signal<Record<string, SourceReview | null>>({});
  protected reviewErrors = signal<Set<string>>(new Set());
  protected reviewBusy = signal<Set<string>>(new Set());
  private admin = inject(AdminService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected candidates = signal<FeedCandidate[]>([]);
  protected total = signal(0);
  protected status = signal<'pending' | 'held' | 'awaiting_human'>('pending');
  protected selected = signal<Set<string>>(new Set());
  protected reviewing = signal(false);
  protected actionBusy = computed(() => this.reviewing() || this.reviewBusy().size > 0);
  protected batchNotice = signal('');
  protected groups = computed(() => {
    const groups = new Map<string, FeedCandidate[]>();
    for (const candidate of this.candidates()) {
      const domain = this.primaryDomain(candidate.source_host);
      groups.set(domain, [...(groups.get(domain) ?? []), candidate]);
    }
    return [...groups.entries()].map(([domain, items]) => ({ domain, items }));
  });
  protected page = signal(1);
  protected pageSize = signal(20);
  protected loading = signal(true);
  /** The queue didn't load (AdminService already toasted why). */
  protected loadFailed = signal(false);
  protected admissionsVersion = signal(0);
  /** Per-status totals for the tabs; null until read or when they cannot be. */
  protected counts = signal<ReviewQueueCounts | null>(null);

  /** Applied to whichever candidate is approved next. */
  protected category = '';
  protected tags = '';
  /** Existing catalog categories, suggested in the category field. */
  protected categoryOptions = signal<string[]>([]);
  protected blockHostOnReject = false;

  ngOnInit(): void {
    this.load();
    this.admin.catalogCategories().subscribe((list) => this.categoryOptions.set(list));
  }

  /**
   * Generation counter for list requests.
   *
   * Reviewing a row triggers a backfill, so several loads can be in flight after
   * a quick run of approvals. They are not interchangeable: an earlier one
   * observed the queue before later approvals landed, so applying it out of order
   * resurrects rows that are already gone. Only the newest response is applied.
   */
  private loadSeq = 0;

  /**
   * @param quiet keeps the rendered rows up while refetching. A backfill after a
   * review must not swap the list for a spinner — that is a full teardown between
   * every two decisions, and the row the operator is reading vanishes underneath
   * them. Navigation and first load still show the spinner, because there is
   * genuinely nothing valid to keep on screen.
   */
  protected load(quiet = false, keepSelected = new Set<string>()): void {
    const seq = ++this.loadSeq;
    this.reviewRead?.unsubscribe();
    // Decisions move rows between tabs, so the totals are read with every list.
    this.admin
      .reviewQueue()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((counts) => {
        if (seq === this.loadSeq) this.counts.set(counts);
      });
    if (!quiet) this.loading.set(true);
    if (!quiet) this.loadFailed.set(false);

    this.admin
      .listCandidates(this.page(), this.pageSize(), this.status())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.loadSeq) return;
          const lastPage = clampPage(this.page(), result.total, this.pageSize());
          if (lastPage !== this.page()) {
            this.page.set(lastPage);
            this.load(quiet, keepSelected);
            return;
          }
          this.candidates.set(result.items);
          this.selected.set(
            new Set(result.items.filter(({ id }) => keepSelected.has(id)).map(({ id }) => id)),
          );
          this.sourceReviews.update((current) => {
            const next = { ...current };
            for (const { id } of result.items) if (!this.reviewBusy().has(id)) delete next[id];
            return next;
          });
          this.total.set(result.total);
          this.loadFailed.set(false);
          this.loading.set(false);
          this.loadSourceReviews(result.items, seq);
        },
        error: () => {
          if (seq !== this.loadSeq) return;
          this.loading.set(false);
          // A quiet backfill keeps the rows the operator is reading. Otherwise
          // the previous status's or page's candidates must not stand in for
          // this one: approving from that list would act on the wrong queue.
          if (quiet) return;
          this.candidates.set([]);
          this.selected.set(new Set());
          this.loadFailed.set(true);
        },
      });
  }

  private nextReviewSeq(id: string): number {
    const seq = (this.reviewSeq.get(id) ?? 0) + 1;
    this.reviewSeq.set(id, seq);
    return seq;
  }

  private loadSourceReviews(candidates: FeedCandidate[], loadSeq: number): void {
    const ids = candidates.map(({ id }) => id).filter((id) => !this.reviewBusy().has(id));
    if (!ids.length) return;
    const sequences = new Map(ids.map((id) => [id, this.nextReviewSeq(id)]));
    const currentIds = () =>
      loadSeq === this.loadSeq
        ? ids.filter((id) => sequences.get(id) === this.reviewSeq.get(id))
        : [];
    // One verification for the whole page; navigation and backfills cancel the
    // previous batch instead of piling up management database connections.
    this.reviewRead = this.admin
      .latestSourceReviews(ids)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items }) => {
          const validIds = currentIds();
          const reviews = new Map(items.map((review) => [review.candidate_id, review]));
          this.sourceReviews.update((current) => {
            const next = { ...current };
            for (const id of validIds) next[id] = reviews.get(id) ?? null;
            return next;
          });
          this.reviewErrors.update((current) => {
            const next = new Set(current);
            for (const id of validIds) next.delete(id);
            return next;
          });
        },
        error: () => {
          this.reviewErrors.update((current) => new Set([...current, ...currentIds()]));
        },
      });
  }

  protected requestReview(candidate: FeedCandidate, retry = false): void {
    if (this.actionBusy()) return;
    const review = this.sourceReviews()[candidate.id];
    if (this.reviewErrors().has(candidate.id)) return;
    if (candidate.manual_override || review?.manual_override) {
      this.toast.warning('此候選已有人工決定，不能由模型覆寫');
      return;
    }
    if (
      !retry &&
      ((review && !this.canRequeue(review)) ||
        (!review && this.sourceReviews()[candidate.id] !== null) ||
        this.reviewErrors().has(candidate.id))
    )
      return;
    if (retry && (!review || !this.canRetry(review))) return;
    const request = retry
      ? this.admin.retrySourceReview(review!.id)
      : this.admin.requestSourceReview(candidate.id);
    this.runReviewAction(candidate.id, request);
  }

  protected disagreement = signal<string | null>(null);

  protected canJudge(candidate: FeedCandidate): boolean {
    const review = this.sourceReviews()[candidate.id];
    return (
      candidate.status === 'pending' &&
      !candidate.manual_override &&
      !!review &&
      !review.manual_override &&
      !review.human_review &&
      !this.reviewErrors().has(candidate.id) &&
      !!review.result &&
      ['awaiting_human', 'rejected', 'deferred'].includes(review.status)
    );
  }

  protected canAgree(candidate: FeedCandidate): boolean {
    const review = this.sourceReviews()[candidate.id];
    return (
      this.canJudge(candidate) &&
      !(review?.status === 'deferred' && review.result?.decision === 'accept')
    );
  }

  /**
   * Reviews on this page that an external agent has not picked up for over an
   * hour. Nothing picks them up unless an agent is connected through the admin
   * MCP, which is easy to miss when source review is switched on with that engine.
   */
  protected waitingForAgent = computed(() => {
    const cutoff = Date.now() - 60 * 60 * 1000;
    return Object.values(this.sourceReviews()).filter((review) => {
      if (!review || review.engine !== 'external_agent' || review.status !== 'ready') return false;
      const since = Date.parse(review.updated_at || review.created_at || '');
      return Number.isFinite(since) && since < cutoff;
    }).length;
  });

  protected canManual(candidate: FeedCandidate): boolean {
    if (this.reviewErrors().has(candidate.id)) return false;
    const review = this.sourceReviews()[candidate.id];
    // A held source is a later manual adjustment, not a second judgment of its AI result.
    // A review still waiting to be picked up (for example by an external agent
    // that is not connected) must not leave the operator unable to decide: a human
    // decision always wins, and the database fences out a model result that
    // arrives afterwards. A review being worked on right now (leased) still
    // blocks, since its result is about to land.
    return (
      candidate.status === 'held' ||
      review === null ||
      (!!review &&
        !review.result &&
        ['failed', 'deferred', 'requested', 'preparing', 'ready'].includes(review.status))
    );
  }

  protected decisionLabel(
    decision: 'accept' | 'reject' | 'abstain' | 'defer' | 'approve' | 'hold',
  ): string {
    return {
      accept: '收錄',
      approve: '收錄',
      reject: '不收錄',
      abstain: '暫緩',
      defer: '保留',
      hold: '保留',
    }[decision];
  }

  protected judgmentOutcome(review: SourceReview, assessment: 'agree' | 'disagree'): string {
    const decision = review.result?.decision;
    if (!decision) return '';
    if (assessment === 'agree')
      return decision === 'abstain'
        ? '保留來源，暫不收錄'
        : decision === 'accept'
          ? '收錄此來源'
          : '拒絕來源，離開候審區';
    return decision === 'abstain'
      ? '自行選擇收錄或不收錄'
      : decision === 'accept'
        ? '拒絕來源，離開候審區'
        : '收錄此來源';
  }

  protected async judgeReview(
    candidate: FeedCandidate,
    assessment: 'agree' | 'disagree',
    decision?: 'accept' | 'reject',
  ): Promise<void> {
    if (
      this.actionBusy() ||
      !this.canJudge(candidate) ||
      (assessment === 'agree' && !this.canAgree(candidate))
    )
      return;
    const review = this.sourceReviews()[candidate.id]!;
    if (assessment === 'disagree' && review.result!.decision === 'abstain' && !decision) {
      this.disagreement.set(candidate.id);
      return;
    }
    this.beginActions([candidate.id]);
    const outcome = decision
      ? decision === 'accept'
        ? '收錄此來源'
        : '拒絕來源，離開候審區'
      : this.judgmentOutcome(review, assessment);
    const ok = await this.confirm.ask({
      heading: `${assessment === 'agree' ? '同意' : '拒絕'} AI 決策？`,
      body: `AI 建議${this.decisionLabel(review.result!.decision)}。本次人工決定將${outcome}，並記錄為「人工${assessment === 'agree' ? '同意' : '不同意'} AI」。`,
      confirmLabel: outcome,
      danger: outcome.startsWith('拒絕'),
    });
    if (this.destroyRef.destroyed) return;
    if (!ok) {
      this.reviewBusy.set(new Set());
      return;
    }
    this.disagreement.set(null);
    this.runReviewAction(
      candidate.id,
      this.admin.judgeSourceReview(review.id, assessment, decision),
    );
  }

  private runReviewAction(id: string, request: Observable<SourceReview>): void {
    this.beginActions([id]);
    const finished = () => this.reviewBusy.set(new Set());
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (review) => {
        this.sourceReviews.update((current) => ({ ...current, [id]: review }));
        if (review.status === 'accepted') this.admissionsVersion.update((n) => n + 1);
        finished();
        this.toast.info(
          review.request_action === 'reused' ? '沿用既有評審，未建立新任務' : '來源評審作業已更新',
        );
        this.load(true);
      },
      error: () => {
        finished();
        this.load(true);
      },
    });
  }

  private beginActions(ids: string[]): void {
    for (const id of ids) this.nextReviewSeq(id);
    ++this.loadSeq;
    this.reviewRead?.unsubscribe();
    this.reviewBusy.set(new Set(ids));
  }

  protected eligibleCandidates(
    action: 'request' | 'retry' | 'agree' | 'disagree' | 'manual',
  ): FeedCandidate[] {
    return this.candidates().filter((candidate) => {
      if (!this.selected().has(candidate.id) || this.reviewErrors().has(candidate.id)) return false;
      const review = this.sourceReviews()[candidate.id];
      if (action === 'manual') return this.canManual(candidate);
      if (candidate.manual_override || review?.manual_override) return false;
      if (action === 'request') return review === null || (!!review && this.canRequeue(review));
      if (action === 'retry') return !!review && this.canRetry(review);
      return action === 'agree'
        ? this.canAgree(candidate)
        : this.canJudge(candidate) && review?.result?.decision !== 'abstain';
    });
  }

  protected batchRequest(retry = false): void {
    const items = this.eligibleCandidates(retry ? 'retry' : 'request');
    if (this.actionBusy() || this.loading() || !items.length) return;
    this.runBatch(
      items,
      this.admin.batchRequestSourceReviews(
        items.map(({ id }) => id),
        retry,
        retry
          ? Object.fromEntries(items.map(({ id }) => [id, this.sourceReviews()[id]!.id]))
          : undefined,
      ),
    );
  }

  protected batchSummary(assessment: 'agree' | 'disagree'): string {
    const items = this.eligibleCandidates(assessment);
    const count = (decision: string) =>
      items.filter(({ id }) => this.sourceReviews()[id]?.result?.decision === decision).length;
    return `AI 建議：收錄 ${count('accept')}、不收錄 ${count('reject')}、暫緩 ${count('abstain')}`;
  }

  protected async batchJudge(assessment: 'agree' | 'disagree'): Promise<void> {
    const items = this.eligibleCandidates(assessment);
    if (this.actionBusy() || this.loading() || !items.length) return;
    const reviewIds = items.map(({ id }) => this.sourceReviews()[id]!.id);
    const summary = this.batchSummary(assessment);
    const reviewCandidates = new Map(items.map(({ id }) => [this.sourceReviews()[id]!.id, id]));
    this.reviewing.set(true);
    this.beginActions(items.map(({ id }) => id));
    const ok = await this.confirm.ask({
      heading: `批次${assessment === 'agree' ? '同意' : '拒絕'} ${items.length} 項 AI 決策？`,
      body: `${summary}。${assessment === 'agree' ? '每筆依各自 AI 建議處理：收錄、不收錄或保留來源。' : '每筆反向處理：AI 建議收錄改為不收錄，AI 建議不收錄改為收錄；暫緩項目不包含在內，請逐筆選擇。'}只處理適用且選取的項目。`,
      confirmLabel: assessment === 'agree' ? '依各自建議執行' : '反向執行各自決策',
      danger: true,
    });
    if (this.destroyRef.destroyed) return;
    if (!ok) {
      this.reviewing.set(false);
      this.reviewBusy.set(new Set());
      return;
    }
    this.runBatch(items, this.admin.judgeSourceReviews(reviewIds, assessment), reviewCandidates);
  }

  private runBatch(
    items: FeedCandidate[],
    request: Observable<SourceReviewBatchResult>,
    reviewCandidates = new Map(items.map(({ id }) => [this.sourceReviews()[id]?.id, id])),
  ): void {
    const candidateIds = items.map(({ id }) => id);
    this.reviewing.set(true);
    this.batchNotice.set('批次作業處理中…');
    this.beginActions(candidateIds);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        const failed = new Set<string>();
        if (result.items.some((item) => item.ok && item.review?.status === 'accepted'))
          this.admissionsVersion.update((n) => n + 1);
        this.sourceReviews.update((current) => {
          const next = { ...current };
          for (const item of result.items) {
            const id = item.candidate_id ?? reviewCandidates.get(item.review_id);
            if (!id) continue;
            if (item.ok) next[id] = item.review;
            else failed.add(id);
          }
          return next;
        });
        this.reviewing.set(false);
        this.reviewBusy.set(new Set());
        const message = `批次作業完成：成功 ${result.succeeded} 項，失敗 ${result.failed} 項`;
        this.batchNotice.set(
          result.failed ? `${message}；已保留失敗項目選取，請重新確認評審狀態後再試。` : message,
        );
        if (result.failed) this.toast.warning(message);
        else this.toast.info(message);
        this.load(true, failed);
      },
      error: () => {
        this.reviewing.set(false);
        this.reviewBusy.set(new Set());
        this.batchNotice.set('批次作業未完成，請確認最新評審狀態後再試。');
        this.load(true, new Set(candidateIds));
      },
    });
  }

  protected canRetry(review: SourceReview): boolean {
    return (
      ['rejected', 'deferred', 'failed', 'stale'].includes(review.status) && !review.manual_override
    );
  }

  protected canRequeue(review: SourceReview): boolean {
    return (
      !review.manual_override &&
      (review.status === 'stale' ||
        (review.status === 'failed' &&
          review.engine === 'jev' &&
          review.error_code === 'provider_key_missing'))
    );
  }

  protected reviewStatus(review: SourceReview): string {
    const labels: Record<SourceReview['status'], string> = {
      requested: '已排入評審',
      preparing: '準備樣本中',
      ready: '等待評審領取',
      leased: '評審中',
      awaiting_human: '等待人工決策',
      accepted: '已收錄',
      rejected: '未通過',
      deferred: '暫緩',
      failed: '服務失敗',
      stale: '資料已變更',
      overridden: '人工決定優先',
    };
    return labels[review.status];
  }

  protected reviewProblem(review: SourceReview): string {
    if (!['failed', 'deferred', 'stale'].includes(review.status)) return '';
    const messages: Record<string, string> = {
      provider_key_missing:
        '尚未設定 Jev 金鑰。已切換外部引擎時可重新申請；沿用 Jev 時請由部署管理者設定後明確重試。',
      default_demo_content: '樣本只有預設示範文章，請等待實際內容或由管理員覆核。',
      budget_exceeded: '模型預算已達上限，請等待額度恢復或調整預算後重試。',
      provider_outcome_unknown: '請求逾時或中斷，付費結果尚未確認；重試受後台次數限制。',
      request_unknown_paused: '付費請求結果持續不明，已暫停；請檢查請求紀錄後處理。',
      provider_disabled: '評審引擎目前未啟用，請檢查來源評審設定。',
      provider_model_unsupported: '模型版本尚未支援，請選擇目前支援的 Jev 版本。',
      provider_context_limit: '評審資料超出模型上限，請縮減樣本數或規準後重試。',
      sample_fetch_failed: '無法取得來源樣本，請檢查 feed 是否可讀後重試。',
      lease_exhausted: '評審領取後未完成，已達重試上限；請檢查評審服務後重試。',
      provider_http_error: '模型服務未成功回應，請檢查服務與金鑰狀態。',
      provider_invalid_response: '模型回應格式不符合評審規格，請檢查評審服務。',
      provider_response_too_large: '模型回應超出大小上限，請檢查評審服務。',
      request_in_progress: '同一模型請求仍在處理，請稍後重新整理。',
      request_fenced: '評審請求版本已變更，請重新整理後再試。',
      receipt_cache_expired: '已保存的模型結果已過期；按「重試 AI 評審」會重新付費評審。',
      receipt_response_missing: '模型回應紀錄暫時無法取得，請檢查後台服務。',
    };
    if (review.error_code)
      return messages[review.error_code] ?? '評審服務未完成，請檢查服務狀態後重試。';
    if (review.status === 'stale') return '來源或評審設定已變更，請重新評審。';
    if (review.status === 'deferred') {
      if (review.result?.reason_codes.includes('low_confidence'))
        return '評審信心不足，請補充樣本或檢查收錄規準後重試。';
      return '樣本或評審結果未達收錄門檻，請檢查來源內容與評審設定後重試。';
    }
    return '評審服務未完成，請檢查服務狀態後重試。';
  }

  protected reasonLabel(code: string): string {
    const labels: Record<string, string> = {
      low_confidence: '信心不足',
      low_information_value: '資訊價值不足',
      spam_signal: '垃圾內容訊號',
      outside_collection_scope: '不符收錄範圍',
      rubric_passed: '符合收錄規準',
      insufficient_sample: '樣本不足',
      original_reporting: '原創報導',
      informative: '具資訊價值',
    };
    return labels[code] ?? code;
  }

  /** A tab's label with its total when known, e.g. 待審核（44）. */
  protected tabLabel(label: string, key: keyof ReviewQueueCounts): string {
    const counts = this.counts();
    return counts ? `${label}（${counts[key]}）` : label;
  }

  protected percent(value: number): number {
    return Math.round(value * 100);
  }

  protected changeStatus(status: 'pending' | 'held' | 'awaiting_human'): void {
    if (status === this.status()) return;
    this.batchNotice.set('');
    this.status.set(status);
    this.page.set(1);
    this.load();
  }

  protected toggle(id: string, checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      checked ? next.add(id) : next.delete(id);
      return next;
    });
  }

  protected toggleGroup(items: FeedCandidate[], checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      for (const item of items) checked ? next.add(item.id) : next.delete(item.id);
      return next;
    });
  }

  protected someSelected(items: FeedCandidate[]): boolean {
    return items.some((item) => this.selected().has(item.id));
  }

  protected allSelected(items: FeedCandidate[]): boolean {
    return items.length > 0 && items.every((item) => this.selected().has(item.id));
  }

  protected async bulk(action: 'approve' | 'hold' | 'reject'): Promise<void> {
    const items = this.eligibleCandidates('manual');
    if (!items.length || this.actionBusy() || this.loading()) return;
    this.reviewing.set(true);

    if (action === 'reject' && this.blockHostOnReject) {
      const ok = await this.confirm.ask({
        heading: `拒絕並封鎖 ${items.length} 個候選？`,
        body: '將封鎖所選候選的所有網域，之後不會再探測這些網域。',
        confirmLabel: '批量拒絕並封鎖',
        danger: true,
      });
      if (!ok || this.destroyRef.destroyed) {
        this.reviewing.set(false);
        return;
      }
    }

    const tags = this.parsedTags();
    const requests: Observable<unknown>[] = items.map((candidate) =>
      action === 'approve'
        ? this.admin.approveCandidate(candidate.id, {
            category: this.category.trim() || null,
            tags,
          })
        : action === 'hold'
          ? this.admin.holdCandidate(candidate.id, { note: null })
          : this.admin.rejectCandidate(candidate.id, {
              note: null,
              block_host: this.blockHostOnReject,
            }),
    );

    this.beginActions(items.map(({ id }) => id));
    let finished = 0;
    let succeeded = 0;
    const completeOne = (ok: boolean) => {
      finished += 1;
      if (ok) succeeded += 1;
      if (finished !== requests.length) return;
      this.reviewing.set(false);
      this.reviewBusy.set(new Set());
      this.toast.info(`批量作業完成：${succeeded}/${items.length}`);
      if (action === 'approve' && succeeded) this.admissionsVersion.update((n) => n + 1);
      this.load();
    };
    // Each legacy decision verifies management authentication separately; bound
    // concurrency so a full page cannot exhaust the verification worker pool.
    from(requests)
      .pipe(
        mergeMap(
          (request) =>
            request.pipe(
              map(() => true),
              catchError(() => of(false)),
            ),
          2,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ok) => completeOne(ok));
  }

  private primaryDomain(host: string | null): string {
    if (!host) return '(未知網域)';
    const labels = host.toLowerCase().replace(/\.$/, '').split('.');
    if (labels.length <= 2) return labels.join('.');
    const compoundSuffixes = new Set([
      'co.uk',
      'org.uk',
      'com.au',
      'com.cn',
      'com.hk',
      'com.tw',
      'co.jp',
    ]);
    const suffix = labels.slice(-2).join('.');
    return labels.slice(compoundSuffixes.has(suffix) ? -3 : -2).join('.');
  }

  protected onPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
    this.load();
  }

  protected approve(candidate: FeedCandidate): void {
    if (this.actionBusy() || !this.canManual(candidate)) return;
    this.beginActions([candidate.id]);
    const tags = this.parsedTags();

    this.admin
      .approveCandidate(candidate.id, { category: this.category.trim() || null, tags })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (feed) => {
          this.reviewBusy.set(new Set());
          this.toast.success(`已入庫：${feed.title}`);
          this.admissionsVersion.update((n) => n + 1);
          this.remove(candidate.id);
        },
        // A 409 means it was already rejected elsewhere, so the row on screen is
        // stale. AdminService has explained it; reload so it disappears.
        error: () => {
          this.reviewBusy.set(new Set());
          this.load();
        },
      });
  }

  protected hold(candidate: FeedCandidate): void {
    if (this.actionBusy() || !this.canManual(candidate)) return;
    this.beginActions([candidate.id]);
    this.admin
      .holdCandidate(candidate.id, { note: null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.reviewBusy.set(new Set());
          this.toast.info('已保留為備用 RSS 節點');
          this.remove(candidate.id);
        },
        error: () => {
          this.reviewBusy.set(new Set());
          this.load();
        },
      });
  }

  private parsedTags(): string[] {
    return this.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  protected async reject(candidate: FeedCandidate): Promise<void> {
    if (this.actionBusy() || !this.canManual(candidate)) return;
    this.beginActions([candidate.id]);
    if (this.blockHostOnReject) {
      const host = candidate.source_host ?? '該網域';
      const ok = await this.confirm.ask({
        heading: `一併封鎖 ${host}？`,
        body: `封鎖的是整個網域，不只是這一列。之後這個網域上的任何來源都不會再被提議，而且 API 沒有解除封鎖的端點。`,
        confirmLabel: '拒絕並封鎖',
        danger: true,
      });
      if (!ok || this.destroyRef.destroyed) {
        this.reviewBusy.set(new Set());
        if (!this.destroyRef.destroyed) this.load(true);
        return;
      }
    }

    this.admin
      .rejectCandidate(candidate.id, { note: null, block_host: this.blockHostOnReject })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.reviewBusy.set(new Set());
          this.toast.info(this.blockHostOnReject ? '已拒絕並封鎖該網域' : '已拒絕');
          this.remove(candidate.id);
        },
        error: () => {
          this.reviewBusy.set(new Set());
          this.load();
        },
      });
  }

  /**
   * Drops a reviewed row and refills the page from the server.
   *
   * The local removal is what makes the click feel instant, but it cannot be the
   * whole story. The backend paginates with `.range(offset, …)` over rows filtered
   * to `status = 'pending'`, and reviewing a row takes it out of that filter — so
   * every candidate after it shifts down one index. Drop a row from page 1 without
   * refetching and the first candidate of page 2 has silently moved onto page 1,
   * which we are no longer showing; press Next and it is skipped. One row per
   * review, never seen, with nothing on screen to suggest anything was missed.
   * That is a bad failure for a queue whose entire job is "look at every row".
   *
   * A page-based API cannot express "resume from offset 19", so compensating at
   * navigation time is not available: the only way to stay aligned is to refetch
   * while still on the page. Quietly, so the list does not blink between decisions.
   *
   * Clamped first because reviewing shifts the boundaries: the current index can
   * end up past the end, and the empty branch hides the paginator with it.
   */
  private remove(id: string): void {
    // Navigation may have replaced the page while this write was in flight.
    if (!this.candidates().some((candidate) => candidate.id === id)) {
      this.load(true);
      return;
    }
    this.nextReviewSeq(id);
    this.reviewRead?.unsubscribe();
    this.candidates.update((list) => list.filter((c) => c.id !== id));
    this.total.update((n) => Math.max(0, n - 1));

    if (this.total() === 0) return;

    this.page.set(clampPage(this.page(), this.total(), this.pageSize()));
    this.load(this.candidates().length > 0);
  }
}
