import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AppRoute =
  | '/'
  | '/dashboard'
  | '/companion'
  | '/scam-shield'
  | '/check-in'
  | '/lessons'
  | '/reminders'
  | '/permissions'
  | '/messaging'
  | '/caregiver'
  | '/admin'
  | '/settings';

const KNOWN_ROUTES = new Set<AppRoute>([
  '/',
  '/dashboard',
  '/companion',
  '/scam-shield',
  '/check-in',
  '/lessons',
  '/reminders',
  '/permissions',
  '/messaging',
  '/caregiver',
  '/admin',
  '/settings',
]);

function normalizePath(pathname: string): AppRoute {
  const clean = (pathname.replace(/\/+$/, '') || '/') as AppRoute;
  return KNOWN_ROUTES.has(clean) ? clean : '/';
}

interface RouterContextValue {
  route: AppRoute;
  navigate: (to: AppRoute) => void;
}

const RouterContext = createContext<RouterContextValue>({
  route: '/',
  navigate: () => {},
});

export function WebRouterProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>(() => normalizePath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: AppRoute) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return <RouterContext.Provider value={{ route, navigate }}>{children}</RouterContext.Provider>;
}

export function useWebRouter() {
  return useContext(RouterContext);
}
