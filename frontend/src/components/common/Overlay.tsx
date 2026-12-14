import React from 'react';
import { createPortal } from 'react-dom';

/**
 * Puts a popup directly in the document body. Left inside its page, a popup stays in that page's layer, and the
 * bottom navigation is drawn over its buttons whatever z-index it has.
 */
export const Overlay: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  createPortal(<div className="text-text-primary">{children}</div>, document.body);
