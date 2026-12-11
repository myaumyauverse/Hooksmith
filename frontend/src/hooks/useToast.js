// Why: lets any component show a short message without passing callbacks down the tree.
import { createContext, useContext } from 'react';

export const ToastContext = createContext({ showToast: () => {} });

export const useToast = () => useContext(ToastContext);
