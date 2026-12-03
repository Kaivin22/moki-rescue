import { useState } from 'react';
import { AppButton } from './AppButton';
import { ConfirmDialog } from './ConfirmDialog';
import { useI18n } from '@/src/i18n';

export function ConfirmAction({
  title,
  message,
  onConfirm,
}: {
  title: string;
  message: string;
  onConfirm: () => Promise<unknown>;
}) {
  const en = useI18n((s) => s.language === 'en');
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton title={title} variant="ghost" onPress={() => setOpen(true)} />
      {open && (
        <ConfirmDialog
          visible
          title={title}
          message={message}
          onClose={() => setOpen(false)}
          actions={[
            { text: en ? 'Cancel' : 'Hủy', style: 'cancel' },
            { text: en ? 'Confirm' : 'Xác nhận', style: 'destructive', onPress: onConfirm },
          ]}
        />
      )}
    </>
  );
}
