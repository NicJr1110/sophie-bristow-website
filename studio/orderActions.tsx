import { useState } from 'react';
import { Button, Card, Flex, Label, Stack, Text, TextInput } from '@sanity/ui';
import { useClient, type DocumentActionComponent } from 'sanity';

const SITE_URL = (process.env.SANITY_STUDIO_SITE_URL || 'https://sophiebristow.com').replace(/\/$/, '');

type OrderDoc = {
  status?: string;
  customer?: { name?: string; email?: string };
  emails?: { posted?: boolean };
};

/**
 * "Mark as posted" on an order: records it, then asks the website to email the buyer.
 * If only the email failed, the button stays and sends just the email.
 */
export const MarkAsPosted: DocumentActionComponent = ({ id, published, onComplete }) => {
  const client = useClient({ apiVersion: '2025-02-19' });
  const order = published as OrderDoc | null;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [carrier, setCarrier] = useState('Royal Mail');
  const [tracking, setTracking] = useState('');
  const [problem, setProblem] = useState('');

  if (!order || order.status === 'refunded') return null;
  const isPosted = order.status === 'posted';
  const name = order.customer?.name?.split(' ')[0] || 'the buyer';
  if (isPosted && order.emails?.posted) return { label: 'Posted, and they’ve been told', tone: 'positive', disabled: true };

  const close = () => {
    setOpen(false);
    setProblem('');
    onComplete();
  };

  const go = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (!isPosted) {
        await client
          .patch(id)
          .set({
            status: 'posted',
            postedAt: new Date().toISOString(),
            ...(carrier.trim() ? { carrier: carrier.trim() } : {}),
            ...(tracking.trim() ? { tracking: tracking.trim() } : {}),
          })
          .commit();
      }
    } catch {
      setBusy(false);
      setProblem('That didn’t save. Check your connection and try again.');
      return;
    }
    try {
      // Sent as plain text so the browser doesn't need to ask permission first.
      const res = await fetch(`${SITE_URL}/api/posted`, { method: 'POST', body: JSON.stringify({ order: id }) });
      if (!res.ok) throw new Error(String(res.status));
      setBusy(false);
      close();
    } catch {
      setBusy(false);
      setProblem(`It’s marked as posted, but the email to ${name} didn’t send. Try again, or email them yourself.`);
    }
  };

  return {
    label: isPosted ? 'Send the “posted” email' : 'Mark as posted',
    tone: 'primary',
    onHandle: () => setOpen(true),
    dialog: open && {
      type: 'dialog',
      header: isPosted ? 'Send the “posted” email' : 'Mark as posted',
      onClose: close,
      content: (
        <Stack space={4}>
          <Text size={1}>
            {name} will get an email at {order.customer?.email} saying their order is in the post.
          </Text>
          {!isPosted && (
            <>
              <Stack space={2}>
                <Label as="label" htmlFor="carrier">Sent with</Label>
                <TextInput id="carrier" value={carrier} onChange={(e) => setCarrier(e.currentTarget.value)} />
              </Stack>
              <Stack space={2}>
                <Label as="label" htmlFor="tracking">Tracking number (if you have one)</Label>
                <TextInput id="tracking" value={tracking} onChange={(e) => setTracking(e.currentTarget.value)} />
              </Stack>
            </>
          )}
          {problem && (
            <Card padding={3} radius={2} tone="critical" role="alert">
              <Text size={1}>{problem}</Text>
            </Card>
          )}
          <Flex justify="flex-end" gap={2}>
            <Button mode="bleed" text="Cancel" onClick={close} disabled={busy} />
            <Button tone="primary" text={busy ? 'Sending…' : isPosted ? 'Send email' : 'Mark as posted and email'} onClick={go} disabled={busy} />
          </Flex>
        </Stack>
      ),
    },
  };
};
