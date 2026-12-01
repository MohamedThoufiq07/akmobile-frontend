import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

/**
 * A centered confirmation dialog (instead of the browser's confirm() box).
 *
 *   const { ask, dialog } = useLocalConfirm();
 *   if (!(await ask({ title: 'Cancel order?', message: '...', confirmText: 'Yes' }))) return;
 *   ...
 *   return (<>... {dialog}</>);
 *
 * Works anywhere (no provider needed).
 */
export default function useLocalConfirm() {
  const [options, setOptions] = useState(null);
  const resolver = useRef(null);

  const ask = useCallback(
    (opts) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setOptions(opts);
      }),
    []
  );

  const close = (answer) => {
    setOptions(null);
    if (resolver.current) resolver.current(answer);
    resolver.current = null;
  };

  const dialog = (
    <ConfirmDialog
      isOpen={Boolean(options)}
      title={options?.title}
      message={options?.message}
      confirmText={options?.confirmText || 'Confirm'}
      cancelText={options?.cancelText || 'Cancel'}
      variant={options?.variant || 'danger'}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  );

  return { ask, dialog };
}
