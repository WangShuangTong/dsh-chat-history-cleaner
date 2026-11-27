/** Localized copy for the history cleaner UI (zh-CN with an English fallback). */

/** Supported interface languages. */
export type Lang = 'zh' | 'en'

const ZH = {
  sectionLabel: '历史会话',
  menuDelete: '删除会话…',
  deleteTitle: '删除会话',
  deleteMessage: '「{title}」将移到回收站，可稍后在“设置 → 历史会话”中恢复。运行中的会话无法删除。',
  confirmTrash: '移到回收站',
  cancel: '取消',
  close: '关闭',
  toastMoved: '已移到回收站',
  toastNotFound: '会话已不存在',
  toastRestored: '已恢复',
  toastPurged: '已彻底删除',
  toastFailed: '操作失败：{message}',
  errorLive: '该会话当前已打开，请切换到其他会话后再试。',
  errorChildLive: '该会话包含正在运行的子代理，无法删除。',
  errorSubagent: '子代理会话不能单独删除。',
  errorUnsupported: '当前存储后端不支持删除。',
  errorTargetExists: '目标位置已存在同名会话。',
  errorInvalidEntry: '回收站条目已损坏或无法读取。',
  errorNetwork: '无法连接 DSH 宿主。',
  errorUnavailable: '会话存储不可用。',
  errorGeneric: '未知错误',
  cannotDeleteTitle: '无法删除会话',
  cannotDeleteHint: '该会话当前处于打开或运行状态，暂不能删除。请先切换到其他会话，或重启 Desktop 释放打开状态；设置页默认只显示可删除的会话。',
  noticeBlocked: '有 {n} 个会话当前处于打开/运行状态，暂不能删除。默认只显示可删除的会话；切换到「全部」或「受限」可查看它们。',
  settingsDescription: '按标题查找并打开会话继续；删除的会话会移到回收站，运行中的会话和子代理会话不能直接删除。',
  refresh: '刷新',
  projectFilter: '项目',
  projectAll: '全部项目',
  projectNoCwd: '无项目目录',
  searchPlaceholder: '搜索会话标题…',
  searchAllStatuses: '搜索时会包含打开中、运行中和已归档的会话。',
  openSession: '打开',
  restoreAndOpen: '恢复并打开',
  openFailed: '打开失败：{message}',
  openUnavailable: '无法打开会话：当前界面没有提供会话打开入口。',
  openSubagentBlocked: '子代理会话不能在这里单独打开。',
  filterAll: '全部',
  filterDeletable: '可删除',
  filterArchived: '已归档',
  filterBlocked: '受限',
  sortUpdated: '最近更新',
  sortSize: '占用大小',
  sortTitle: '标题',
  selectAll: '全选',
  selected: '已选 {n} 项',
  selectedBytes: '合计 {size}',
  deleteSelected: '移到回收站',
  clearSelection: '清除选择',
  tableTitle: '会话',
  tableCwd: '目录',
  tableUpdated: '更新时间',
  tableSize: '大小',
  tableState: '状态',
  badgeArchived: '已归档',
  badgeLive: '打开中',
  badgeRunning: '运行中',
  badgePinned: '置顶',
  badgeChildren: '子代理 {n}',
  badgeBlocked: '受限',
  emptySessions: '暂无会话',
  emptyMatches: '没有匹配的会话',
  emptyTrash: '回收站为空',
  loading: '加载中…',
  retry: '重试',
  loadError: '加载失败：{message}',
  trashTitle: '回收站',
  trashDescription: '条目可恢复；彻底删除后不可恢复。',
  trashDeletedAt: '删除于 {time}',
  trashSessionCount: '{n} 个会话',
  trashEntryCount: '{n} 个条目',
  trashRestore: '恢复',
  trashPurge: '彻底删除',
  trashPurgeAll: '清空回收站',
  trashRestoreTitle: '恢复回收站条目？',
  trashRestoreMessage: '将把该条目的 {n} 个会话恢复到原目录。',
  trashPurgeTitle: '彻底删除回收站条目？',
  trashPurgeEntryMessage: '将永久删除该条目（{size}），不可恢复。',
  trashPurgeAllMessage: '将永久删除 {n} 个条目（{size}），不可恢复。',
  trashInvalid: '条目损坏',
  batchDeleteTitle: '删除选中的会话？',
  batchDeleteMessage: '将把 {n} 个会话移到回收站（合计 {size}），可稍后恢复。',
  untitled: '未命名会话',
  iconLabel: '历史会话清理',
} as const

type CopyKey = keyof typeof ZH

const EN: Record<CopyKey, string> = {
  sectionLabel: 'Session history',
  menuDelete: 'Delete session…',
  deleteTitle: 'Delete session',
  deleteMessage: '“{title}” will be moved to the trash and can be restored later in Settings → Session history. Running sessions cannot be deleted.',
  confirmTrash: 'Move to trash',
  cancel: 'Cancel',
  close: 'Close',
  toastMoved: 'Moved to the trash',
  toastNotFound: 'The session no longer exists',
  toastRestored: 'Restored',
  toastPurged: 'Permanently deleted',
  toastFailed: 'Operation failed: {message}',
  errorLive: 'This session is currently open. Switch to another session and try again.',
  errorChildLive: 'This session has a running subagent and cannot be deleted.',
  errorSubagent: 'Subagent sessions cannot be deleted individually.',
  errorUnsupported: 'This storage backend does not support deletion.',
  errorTargetExists: 'A session already exists at the restore target.',
  errorInvalidEntry: 'The trash entry is damaged or unreadable.',
  errorNetwork: 'Cannot reach the DSH host.',
  errorUnavailable: 'Session storage is unavailable.',
  errorGeneric: 'Unknown error',
  cannotDeleteTitle: 'Cannot delete session',
  cannotDeleteHint: 'This session is currently open or running, so it cannot be deleted. Switch to another session, or restart Desktop to release the open state; Settings shows only deletable sessions by default.',
  noticeBlocked: '{n} sessions are currently open or running and cannot be deleted. Only deletable sessions are shown by default; switch to “All” or “Blocked” to view them.',
  settingsDescription: 'Find a session by title and open it to continue; deleted sessions move to the trash, while running and subagent sessions cannot be deleted directly.',
  refresh: 'Refresh',
  projectFilter: 'Project',
  projectAll: 'All projects',
  projectNoCwd: 'No project directory',
  searchPlaceholder: 'Search session title…',
  searchAllStatuses: 'Search includes open, running, and archived sessions.',
  openSession: 'Open',
  restoreAndOpen: 'Restore & open',
  openFailed: 'Could not open: {message}',
  openUnavailable: 'Cannot open this session: the interface exposes no session-open entry point.',
  openSubagentBlocked: 'A subagent session cannot be opened on its own here.',
  filterAll: 'All',
  filterDeletable: 'Deletable',
  filterArchived: 'Archived',
  filterBlocked: 'Blocked',
  sortUpdated: 'Recently updated',
  sortSize: 'Size',
  sortTitle: 'Title',
  selectAll: 'Select all',
  selected: '{n} selected',
  selectedBytes: '{size} total',
  deleteSelected: 'Move to trash',
  clearSelection: 'Clear selection',
  tableTitle: 'Session',
  tableCwd: 'Directory',
  tableUpdated: 'Updated',
  tableSize: 'Size',
  tableState: 'State',
  badgeArchived: 'Archived',
  badgeLive: 'Open',
  badgeRunning: 'Running',
  badgePinned: 'Pinned',
  badgeChildren: '{n} subagents',
  badgeBlocked: 'Blocked',
  emptySessions: 'No sessions',
  emptyMatches: 'No matching sessions',
  emptyTrash: 'The trash is empty',
  loading: 'Loading…',
  retry: 'Retry',
  loadError: 'Failed to load: {message}',
  trashTitle: 'Trash',
  trashDescription: 'Entries can be restored; permanent deletion cannot be undone.',
  trashDeletedAt: 'Deleted {time}',
  trashSessionCount: '{n} sessions',
  trashEntryCount: '{n} entries',
  trashRestore: 'Restore',
  trashPurge: 'Delete permanently',
  trashPurgeAll: 'Empty trash',
  trashRestoreTitle: 'Restore trash entries?',
  trashRestoreMessage: 'Restore the entry’s {n} sessions to their original directories.',
  trashPurgeTitle: 'Permanently delete trash entries?',
  trashPurgeEntryMessage: 'This permanently deletes the entry ({size}) and cannot be undone.',
  trashPurgeAllMessage: 'This permanently deletes {n} entries ({size}) and cannot be undone.',
  trashInvalid: 'Damaged entry',
  batchDeleteTitle: 'Delete selected sessions?',
  batchDeleteMessage: 'Move {n} sessions to the trash ({size}); they can be restored later.',
  untitled: 'Untitled session',
  iconLabel: 'Session history cleaner',
}

/** Translate one key and substitute `{name}` placeholders. */
export type Translator = (key: CopyKey, values?: Readonly<Record<string, string | number>>) => string

/**
 * Resolve the interface language from the document language.
 * @returns `zh` for Chinese documents, otherwise `en`.
 */
export function resolveLang(): Lang {
  try {
    const lang = document.documentElement.lang.toLowerCase()
    return lang.startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}

/**
 * Build one translator bound to a language.
 * @param lang - interface language.
 */
export function createTranslator(lang: Lang): Translator {
  const dictionary = lang === 'zh' ? ZH : EN
  return (key, values = {}) => {
    const template = dictionary[key]
    return template.replace(/\{(\w+)\}/gu, (match, name: string) => {
      const value = values[name]
      return value === undefined ? match : String(value)
    })
  }
}

/** Localized label for one operation result code. */
export function errorForCode(code: string, t: Translator): string {
  switch (code) {
    case 'live': return t('errorLive')
    case 'child-live': return t('errorChildLive')
    case 'subagent': return t('errorSubagent')
    case 'unsupported-storage': return t('errorUnsupported')
    case 'target-exists': return t('errorTargetExists')
    case 'invalid-entry': return t('errorInvalidEntry')
    case 'history/network': return t('errorNetwork')
    case 'history/unavailable': return t('errorUnavailable')
    default: return t('errorGeneric')
  }
}
