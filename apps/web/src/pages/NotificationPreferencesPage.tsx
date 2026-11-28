import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DELIVERY_STATUSES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_DIGEST_FREQUENCIES,
  type DeliveryStatus,
  type NotificationChannel,
  type NotificationDeliveryDto,
  type NotificationDigestFrequency,
  type NotificationPreferenceDto,
  type Paginated,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination, toneForStatus,
} from '../components/ui';
import { formatDateTime } from '../format';

interface PreferenceForm {
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  webhookEnabled: boolean;
  digestFrequency: NotificationDigestFrequency;
}

interface TestForm {
  channel: NotificationChannel;
  recipient: string;
  subject: string;
  message: string;
}

export default function NotificationPreferencesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canViewDeliveries = hasPermission('notification.delivery.view');
  const [page, setPage] = useState(1);
  const [preferenceForm, setPreferenceForm] = useState<PreferenceForm>({
    emailEnabled: true,
    smsEnabled: false,
    inAppEnabled: true,
    webhookEnabled: false,
    digestFrequency: 'OFF',
  });
  const [testForm, setTestForm] = useState<TestForm>({ channel: 'EMAIL', recipient: '', subject: '', message: '' });
  const [channelFilter, setChannelFilter] = useState<NotificationChannel | ''>('');
  const [statusFilter, setStatusFilter] = useState<DeliveryStatus | ''>('');
  const [error, setError] = useState('');

  const preferences = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => api<NotificationPreferenceDto>('/notifications/preferences'),
  });

  const deliveries = useQuery({
    queryKey: ['notification-deliveries', { page, channelFilter, statusFilter }],
    enabled: canViewDeliveries,
    queryFn: () =>
      api<Paginated<NotificationDeliveryDto>>(`/notifications/deliveries${qs({ page, pageSize: 20, channel: channelFilter, status: statusFilter })}`),
  });

  useEffect(() => {
    if (!preferences.data) return;
    setPreferenceForm({
      emailEnabled: preferences.data.emailEnabled,
      smsEnabled: preferences.data.smsEnabled,
      inAppEnabled: preferences.data.inAppEnabled,
      webhookEnabled: preferences.data.webhookEnabled,
      digestFrequency: preferences.data.digestFrequency,
    });
  }, [preferences.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
    void queryClient.invalidateQueries({ queryKey: ['notification-deliveries'] });
  };

  const savePreferences = useMutation({
    mutationFn: (input: PreferenceForm) =>
      api<NotificationPreferenceDto>('/notifications/preferences', { method: 'PATCH', body: JSON.stringify(input) }),
    onSuccess: () => {
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  const sendTest = useMutation({
    mutationFn: (input: TestForm) =>
      api<NotificationDeliveryDto>('/notifications/test-delivery', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setTestForm((current) => ({ ...current, subject: '', message: '' }));
      setPage(1);
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  function submitPreferences(event: FormEvent) {
    event.preventDefault();
    setError('');
    savePreferences.mutate(preferenceForm);
  }

  function submitTest(event: FormEvent) {
    event.preventDefault();
    setError('');
    sendTest.mutate(testForm);
  }

  return (
    <>
      <PageHeader title="Notification preferences" subtitle="Choose how you receive HR and security notifications" />
      {error ? <ErrorBlock message={error} /> : null}

      <Card title="Channel preferences" className="mb-6">
        {preferences.isLoading ? <Loading /> : null}
        {preferences.isError ? <ErrorBlock message={preferences.error.message} /> : null}
        {preferences.data ? (
          <form onSubmit={submitPreferences} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={preferenceForm.emailEnabled}
                  onChange={(event) => setPreferenceForm({ ...preferenceForm, emailEnabled: event.target.checked })}
                />
                Email
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={preferenceForm.smsEnabled}
                  onChange={(event) => setPreferenceForm({ ...preferenceForm, smsEnabled: event.target.checked })}
                />
                SMS
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={preferenceForm.inAppEnabled}
                  onChange={(event) => setPreferenceForm({ ...preferenceForm, inAppEnabled: event.target.checked })}
                />
                In app
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={preferenceForm.webhookEnabled}
                  onChange={(event) => setPreferenceForm({ ...preferenceForm, webhookEnabled: event.target.checked })}
                />
                Webhook
              </label>
            </div>
            <div className="max-w-sm">
              <Field label="Digest frequency">
                <select
                  className={inputClass}
                  value={preferenceForm.digestFrequency}
                  onChange={(event) =>
                    setPreferenceForm({ ...preferenceForm, digestFrequency: event.target.value as NotificationDigestFrequency })
                  }
                >
                  {NOTIFICATION_DIGEST_FREQUENCIES.map((frequency) => (
                    <option key={frequency} value={frequency}>{frequency}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Button type="submit" disabled={savePreferences.isPending || preferences.isLoading}>
              {savePreferences.isPending ? 'Saving…' : 'Save preferences'}
            </Button>
          </form>
        ) : null}
      </Card>

      <Card title="Test delivery" className="mb-6">
        <form onSubmit={submitTest} className="grid gap-4 md:grid-cols-2">
          <Field label="Channel">
            <select
              className={inputClass}
              value={testForm.channel}
              onChange={(event) => setTestForm({ ...testForm, channel: event.target.value as NotificationChannel })}
            >
              {NOTIFICATION_CHANNELS.map((channel) => <option key={channel} value={channel}>{channel.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Recipient">
            <input
              className={inputClass}
              value={testForm.recipient}
              onChange={(event) => setTestForm({ ...testForm, recipient: event.target.value })}
              maxLength={254}
              placeholder="email, phone number or webhook URL"
              required
            />
          </Field>
          <Field label="Subject">
            <input
              className={inputClass}
              value={testForm.subject}
              onChange={(event) => setTestForm({ ...testForm, subject: event.target.value })}
              maxLength={120}
              required
            />
          </Field>
          <div className="md:col-span-2">
            <Field label="Message">
              <textarea
                className={inputClass}
                rows={3}
                value={testForm.message}
                onChange={(event) => setTestForm({ ...testForm, message: event.target.value })}
                maxLength={2000}
                required
              />
            </Field>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={sendTest.isPending}>{sendTest.isPending ? 'Sending…' : 'Send test notification'}</Button>
          </div>
        </form>
      </Card>

      {canViewDeliveries ? (
        <Card title="Delivery history">
          <form onSubmit={(event) => event.preventDefault()} className="mb-4 grid gap-3 sm:grid-cols-3">
            <Field label="Channel">
              <select
                className={inputClass}
                value={channelFilter}
                onChange={(event) => { setChannelFilter(event.target.value as NotificationChannel | ''); setPage(1); }}
              >
                <option value="">All channels</option>
                {NOTIFICATION_CHANNELS.map((channel) => <option key={channel} value={channel}>{channel.replace('_', ' ')}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={statusFilter}
                onChange={(event) => { setStatusFilter(event.target.value as DeliveryStatus | ''); setPage(1); }}
              >
                <option value="">All statuses</option>
                {DELIVERY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            </Field>
          </form>
          {deliveries.isLoading ? <Loading /> : null}
          {deliveries.isError ? <ErrorBlock message={deliveries.error.message} /> : null}
          {deliveries.data?.items.length === 0 ? <EmptyState message="No deliveries match your filters" /> : null}
          {deliveries.data && deliveries.data.items.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr><th>Subject</th><th>Recipient</th><th>Channel</th><th>Status</th><th>Attempts</th><th>Created</th></tr>
                  </thead>
                  <tbody>
                    {deliveries.data.items.map((delivery) => (
                      <tr key={delivery.id}>
                        <td className="font-medium text-slate-900">
                          {delivery.subject}
                          {delivery.error ? <span className="block text-xs text-rose-600">{delivery.error}</span> : null}
                        </td>
                        <td>{delivery.recipient}</td>
                        <td>{delivery.channel.replace('_', ' ')}</td>
                        <td><Badge tone={toneForStatus(delivery.status)}>{delivery.status}</Badge></td>
                        <td>{delivery.attemptCount}</td>
                        <td>{formatDateTime(delivery.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageSize={20} total={deliveries.data.total} onPage={setPage} />
            </>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
