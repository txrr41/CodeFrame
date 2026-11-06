export type StatusLevel = 'ok' | 'warn' | 'error' | 'off';

export type StatusItem = {
  id: 'system' | 'app' | 'vite' | 'plugin' | 'git';
  level: StatusLevel;
  labelKey: string;
  detailKey: string;
  action?: 'runDev' | 'installPlugin' | 'applySessionFix' | 'openSettings';
};
