import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Resets window scroll on every route change. Pages scroll the window itself,
 * so without this a newly opened screen inherits the previous screen's offset
 * (e.g. Transactions opening already scrolled to the bottom after Analytics).
 */
export const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
};

export default ScrollToTop;
