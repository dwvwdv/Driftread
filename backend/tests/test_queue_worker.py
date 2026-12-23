"""Lease loss, queue outages and bounded lifecycle checks use explicit protocols."""
import asyncio
from types import SimpleNamespace
from unittest.mock import patch

import pytest

import main
import worker
from services.job_queue import Job, JobQueue
from services import watchdog
from tests.worker_fakes import MemoryQueue


class RPCClient:
    def __init__(self, replies):
        self.replies = iter(replies)
        self.calls = []

    def rpc(self, name, params):
        self.calls.append((name, params))
        return self

    def execute(self):
        reply = next(self.replies)
        if isinstance(reply, Exception):
            raise reply
        return SimpleNamespace(data=reply)


@pytest.mark.asyncio
async def test_adapter_parses_claim_and_requires_literal_boolean_ack():
    db = RPCClient(['j',[{'id':'j','lease_token':'token','kind':'refresh','attempts':2,'payload':{},'timeout_seconds':1800}],True,False,4])
    queue = JobQueue(db)
    assert await queue.enqueue('refresh',300) == 'j'
    job = await queue.claim('refresh','worker')
    assert job == Job('j','token','refresh',2,{})
    assert await queue.renew(job) is True
    assert await queue.finish(job,True) is False
    assert await queue.reconcile() == 4
    assert [name for name,_ in db.calls] == ['enqueue_background_job','claim_background_job',
        'renew_background_job','finish_background_job','reconcile_background_jobs']
    assert db.calls[0][1]['p_repeat_seconds'] == 300


@pytest.mark.asyncio
async def test_poll_is_one_round_trip_and_returns_next_due_time():
    db = RPCClient([
        {'job': {'id': 'j', 'lease_token': 't', 'kind': 'refresh', 'attempts': 1, 'payload': {},
                 'timeout_seconds': 900}, 'next_available_at': None},
        {'job': None, 'next_available_at': '2026-12-10T00:05:00+00:00'},
    ])
    queue = JobQueue(db)
    job, nxt = await queue.poll('refresh', 'worker', 300)
    assert job == Job('j', 't', 'refresh', 1, {}, 900) and nxt is None
    job, nxt = await queue.poll('refresh', 'worker', 300)
    assert job is None and nxt.isoformat() == '2026-12-10T00:05:00+00:00'
    assert [name for name, _ in db.calls] == ['poll_background_job', 'poll_background_job']
    assert db.calls[0][1] == {'p_kind': 'refresh', 'p_worker_id': 'worker', 'p_lease_seconds': 120,
                              'p_repeat_seconds': 300, 'p_timeout_seconds': 900}


def test_idle_loop_sleeps_until_next_due_job_within_bounds():
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    assert worker._idle_seconds(None) == worker.POLL_SECONDS
    assert worker._idle_seconds(now - timedelta(seconds=5)) == worker.MIN_IDLE_SECONDS
    assert 290 < worker._idle_seconds(now + timedelta(seconds=300)) <= 300
    assert worker._idle_seconds(now + timedelta(days=1)) == worker.MAX_IDLE_SECONDS


@pytest.mark.asyncio
async def test_lease_loss_cancels_action_and_never_acknowledges(monkeypatch):
    monkeypatch.setattr(worker,'RENEW_SECONDS',0.001)
    cancelled = asyncio.Event()
    class LostQueue(MemoryQueue):
        async def renew(self, job):
            return False
    async def action(db):
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()
    with pytest.raises(worker.LeaseLost):
        await worker._leased_action(LostQueue(None), Job('j','t','refresh',1,{}), action, None)
    assert cancelled.is_set()


@pytest.mark.asyncio
async def test_queue_outage_starts_no_action(monkeypatch):
    stop = asyncio.Event()
    invoked=[]
    class DownQueue(MemoryQueue):
        async def reconcile(self):
            stop.set()
            raise RuntimeError('private database details')
    async def action(db):
        invoked.append(True)
    with patch.object(worker,'JobQueue',DownQueue), patch.object(worker,'get_client',return_value=RPCClient([])), \
         patch.object(worker,'OperationsRecorder') as recorder:
        async def pulse(done):
            await done.wait()
        recorder.return_value.pulse.side_effect=pulse
        await worker._run_loop(stop,'refresh',0,action,worker.summarize)
    assert invoked == []


@pytest.mark.asyncio
async def test_stop_during_claim_starts_no_action(monkeypatch):
    stop=asyncio.Event()
    invoked=[]
    class StopQueue(MemoryQueue):
        async def claim(self, kind, worker_id):
            stop.set()
            return await super().claim(kind,worker_id)
    async def action(db):
        invoked.append(True)
    with patch.object(worker,'JobQueue',StopQueue), patch.object(worker,'get_client',return_value=RPCClient([])), \
         patch.object(worker,'OperationsRecorder') as recorder:
        async def pulse(done):
            await done.wait()
        recorder.return_value.pulse.side_effect=pulse
        await worker._run_loop(stop,'refresh',0,action,worker.summarize)
    assert invoked == []
    recorder.return_value.begin.assert_not_called()


@pytest.mark.asyncio
async def test_sigterm_drains_then_cancels_within_bound(monkeypatch):
    monkeypatch.setenv('FEED_REFRESH_ENABLED','true')
    monkeypatch.setenv('FEED_DISCOVERY_ENABLED','false')
    monkeypatch.setenv('ARTICLE_RETENTION_ENABLED','false')
    monkeypatch.setattr(worker,'SHUTDOWN_SECONDS',0.01)
    stopped=[]
    def install(stop):
        asyncio.get_running_loop().call_later(.001,stop.set)
    async def stuck(stop):
        try:
            await asyncio.Event().wait()
        finally:
            stopped.append(True)
    from unittest.mock import AsyncMock
    with patch.object(worker,'_install_signal_handlers',install), patch.object(worker,'run_forever',stuck), \
         patch.object(worker,'run_storage_forever',AsyncMock()), \
         patch.object(worker,'run_source_review_forever',AsyncMock()), \
         patch.object(worker,'run_article_cap_forever',AsyncMock()), \
         patch.object(worker,'run_article_ttl_forever',AsyncMock()), \
         patch.object(worker,'run_retention_forever',AsyncMock()):
        assert await asyncio.wait_for(worker.main(),1) == 0
    assert stopped == [True]


@pytest.mark.asyncio
async def test_storage_loop_uses_queue_even_when_retention_disabled(monkeypatch):
    from unittest.mock import AsyncMock
    from services.operations import OperationsRecorder
    monkeypatch.setenv('ARTICLE_RETENTION_ENABLED', 'false')
    stop = asyncio.Event()
    async def sample(db):
        stop.set()
        return {'recorded': True}
    with patch.object(worker, 'JobQueue', MemoryQueue), patch.object(worker, 'get_client', return_value=None), \
         patch.object(worker, 'record_storage_snapshot', sample), \
         patch.object(OperationsRecorder, 'pulse', AsyncMock()), \
         patch.object(OperationsRecorder, 'begin', AsyncMock(return_value='run')), \
         patch.object(OperationsRecorder, 'finish', AsyncMock()) as finish:
        await asyncio.wait_for(worker.run_storage_forever(stop), 1)
    finish.assert_awaited_once_with('run', 'succeeded', {'recorded': True}, None)


@pytest.mark.asyncio
async def test_main_starts_storage_with_refresh_and_shares_stop_signal(monkeypatch):
    from unittest.mock import AsyncMock
    monkeypatch.setenv('FEED_REFRESH_ENABLED', 'true')
    monkeypatch.setenv('FEED_DISCOVERY_ENABLED', 'false')
    monkeypatch.setenv('ARTICLE_RETENTION_ENABLED', 'false')
    with patch.object(worker, 'run_forever', AsyncMock()) as refresh, \
         patch.object(worker, 'run_storage_forever', AsyncMock()) as storage, \
         patch.object(worker, 'run_source_review_forever', AsyncMock()), \
         patch.object(worker, 'run_article_cap_forever', AsyncMock()), \
         patch.object(worker, 'run_article_ttl_forever', AsyncMock()), \
         patch.object(worker, 'run_retention_forever', AsyncMock()):
        assert await worker.main() == 0
    assert refresh.call_args.args[0] is storage.call_args.args[0]


@pytest.mark.asyncio
async def test_watchdog_records_sweep_and_stops_without_leaking_task(monkeypatch, caplog):
    # Stop from the housekeeping step, on the event loop. Setting the event
    # from inside the RPC's worker thread (call_soon_threadsafe) raced the
    # loop's own stop check, so housekeeping sometimes ran first and the
    # recorded calls differed between runs.
    stop=asyncio.Event()
    housekeeping=[]
    async def prune(db):
        housekeeping.append(db)
        stop.set()
    db=RPCClient([{'new_alerts':1,'recovered':0,'interrupted':1,'reconciled':0}])
    monkeypatch.setattr(watchdog,'WATCHDOG_SECONDS',.001)
    monkeypatch.setattr(watchdog,'get_client',lambda:db)
    monkeypatch.setattr(watchdog,'prune_review_payloads',prune)
    task=asyncio.create_task(watchdog.run_watchdog(stop))
    await asyncio.wait_for(task,1)
    assert db.calls == [('watchdog_worker_operations',{})]
    assert housekeeping == [db]
    assert 'new_alerts=1' in caplog.text


@pytest.mark.asyncio
async def test_api_lifespan_owns_watchdog_task():
    started=asyncio.Event()
    stopped=asyncio.Event()
    async def monitor(stop):
        started.set()
        try:
            await stop.wait()
        finally:
            stopped.set()
    with patch.object(main,'run_migrations'),patch.object(main,'run_backfills'),patch.object(main,'run_watchdog',monitor):
        async with main.lifespan(main.app):
            await asyncio.wait_for(started.wait(),1)
        assert stopped.is_set()


@pytest.mark.asyncio
async def test_total_job_timeout_cancels_action_and_retries(monkeypatch):
    from unittest.mock import AsyncMock
    from services.operations import OperationsRecorder
    stop=asyncio.Event()
    outcomes=[]
    cancelled=asyncio.Event()
    class TimedQueue(MemoryQueue):
        async def claim(self,kind,worker_id):
            return Job('j','t',kind,1,{},.001)
        async def finish(self,job,succeeded,error=None):
            outcomes.append((succeeded,error))
            stop.set()
            return True
    async def never_finishes(db):
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()
    async def pulse(self,done):
        await done.wait()
    with patch.object(worker,'JobQueue',TimedQueue),patch.object(worker,'get_client',return_value=None), \
         patch.object(OperationsRecorder,'pulse',pulse),patch.object(OperationsRecorder,'begin',AsyncMock(return_value='run')), \
         patch.object(OperationsRecorder,'finish',AsyncMock()):
        await asyncio.wait_for(worker._run_loop(stop,'refresh',0,never_finishes,worker.summarize),1)
    assert outcomes==[(False,'TimeoutError')]
    assert cancelled.is_set()
