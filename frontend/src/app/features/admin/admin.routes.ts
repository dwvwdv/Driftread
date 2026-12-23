import { Routes } from '@angular/router';

/**
 * Admin console pages.
 *
 * Replaces the single /admin route whose component stacked six unrelated panels
 * into one scrolling page.
 */
export const ADMIN_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'cleanup',
    title: '批量清理 — Driftread 後台',
    loadComponent: () => import('./cleanup/admin-cleanup').then((m) => m.AdminCleanup),
  },
  {
    path: 'pending-sources',
    title: '待探索來源 — Driftread 後台',
    loadComponent: () =>
      import('./pending-sources/admin-pending-sources').then((m) => m.AdminPendingSources),
  },
  {
    path: 'mcp-authorize',
    title: '授權管理 MCP — Driftread 後台',
    loadComponent: () =>
      import('./mcp-authorize/admin-mcp-authorize').then((m) => m.AdminMcpAuthorize),
  },
  {
    path: 'mcp-connections',
    title: 'MCP 連線 — Driftread 後台',
    loadComponent: () =>
      import('./mcp-connections/admin-mcp-connections').then((m) => m.AdminMcpConnections),
  },
  {
    path: 'dashboard',
    title: '總覽 — Driftread 後台',
    loadComponent: () => import('./dashboard/admin-dashboard').then((m) => m.AdminDashboard),
  },
  {
    path: 'storage',
    title: '儲存與容量 — Driftread 後台',
    loadComponent: () => import('./storage/admin-storage').then((m) => m.AdminStorage),
  },
  {
    path: 'candidates',
    title: '候選審核 — Driftread 後台',
    loadComponent: () => import('./candidates/admin-candidates').then((m) => m.AdminCandidates),
  },
  {
    path: 'feeds',
    title: '信息源管理 — Driftread 後台',
    loadComponent: () => import('./feeds/admin-feeds').then((m) => m.AdminFeeds),
  },
  {
    path: 'frontier',
    title: '探測與目錄 — Driftread 後台',
    loadComponent: () => import('./frontier/admin-frontier').then((m) => m.AdminFrontier),
  },
  // The old combined settings page; its two forms now have their own pages.
  { path: 'settings', pathMatch: 'full', redirectTo: 'discovery-profiles' },
  {
    path: 'discovery-profiles',
    title: '探測方向 — Driftread 後台',
    data: { section: 'profiles' },
    loadComponent: () => import('./settings/admin-settings').then((m) => m.AdminSettings),
  },
  {
    path: 'source-review',
    title: 'AI 來源評審 — Driftread 後台',
    data: { section: 'review' },
    loadComponent: () => import('./settings/admin-settings').then((m) => m.AdminSettings),
  },
  {
    path: 'runtime',
    title: '執行設定 — Driftread 後台',
    loadComponent: () => import('./runtime/admin-runtime').then((m) => m.AdminRuntime),
  },
  {
    path: 'admins',
    title: '管理員 — Driftread 後台',
    loadComponent: () => import('./admins/admin-admins').then((m) => m.AdminAdmins),
  },
  {
    path: 'import',
    title: '匯入 — Driftread 後台',
    loadComponent: () => import('./import/admin-import').then((m) => m.AdminImport),
  },
];
