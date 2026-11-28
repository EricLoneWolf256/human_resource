import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ATTENDANCE_EXCEPTION_STATUSES,
  ATTENDANCE_EXCEPTION_TYPES,
  type AttendanceExceptionDto,
  type AttendanceExceptionStatus,
  type AttendanceExceptionType,
  type Paginated,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination, toneForStatus,
} from '../components/ui';
import { formatDateTime } from '../format';

type Decision = Exclude<AttendanceExceptionStatus, 'PENDING'>;

interface AttendanceForm {
  employeeId: string;
  exceptionType: AttendanceExceptionType;
  occurredDate: string;
  reason: string;
}

interface DecisionInput {
  decision: Decision;
  note?: string;
}

export default function AttendancePage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canView = hasPermission('attendance.view');
  const canManage = hasPermission('attendance.manage');
  const canApprove = hasPermission('attendance.approve');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<AttendanceExceptionStatus | ''>('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<AttendanceForm>({
    employeeId: '',
    exceptionType: 'MISSING_CLOCK_IN',
    occurredDate: '',
    reason: '',
  });
  const [decisionId, setDecisionId] = useState('');
  const [decision, setDecision] = useState<Decision>('APPROVED');
  const [decisionNote, setDecisionNote] = useState('');
  const [error, setError] = useState('');

  const exceptions = useQuery({
    queryKey: ['attendance', { page, statusFilter }],
    enabled: canView,
    queryFn: () =>
      api<Paginated<AttendanceExceptionDto>>(`/attendance${qs({ page, pageSize: 20, status: statusFilter })}`),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createException = useMutation({
    mutationFn: (input: { employeeId: string; exceptionType: AttendanceExceptionType; occurredAt: string; reason: string }) =>
      api<AttendanceExceptionDto>('/attendance', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setForm({ employeeId: '', exceptionType: 'MISSING_CLOCK_IN', occurredDate: '', reason: '' });
      setShowCreate(false);
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  const decideException = useMutation({
    mutationFn: ({ id, input }: { id: string; input: DecisionInput }) =>
      api<AttendanceExceptionDto>(`/attendance/${id}/decision`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setDecisionId('');
      setDecisionNote('');
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  function submitCreate(event: FormEvent) {
    event.preventDefault();
    setError('');
    const occurredAt = new Date(`${form.occurredDate}T00:00:00Z`);
    if (Number.isNaN(occurredAt.getTime())) {
      setError('Choose a valid occurrence date');
      return;
    }
    createException.mutate({
      employeeId: form.employeeId.trim(),
      exceptionType: form.exceptionType,
      occurredAt: occurredAt.toISOString(),
      reason: form.reason.trim(),
    });
  }

  function submitDecision(event: FormEvent, id: string) {
    event.preventDefault();
    setError('');
    decideException.mutate({ id, input: { decision, ...(decisionNote.trim() ? { note: decisionNote.trim() } : {}) } });
  }

  if (!canView) {
    return <ErrorBlock message="You do not have permission to view attendance exceptions." />;
  }

  return (
    <>
      <PageHeader
        title="Attendance"
        subtitle="Record and resolve attendance exceptions"
        actions={canManage ? <Button onClick={() => setShowCreate((value) => !value)}>New exception</Button> : null}
      />
      {error ? <ErrorBlock message={error} /> : null}

      {showCreate && canManage ? (
        <Card title="New attendance exception" className="mb-6">
          <form onSubmit={submitCreate} className="grid gap-4 sm:grid-cols-2">
            <Field label="Employee ID" hint="Paste the employee UUID.">
              <input className={inputClass} value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required />
            </Field>
            <Field label="Exception type">
              <select
                className={inputClass}
                value={form.exceptionType}
                onChange={(event) => setForm({ ...form, exceptionType: event.target.value as AttendanceExceptionType })}
              >
                {ATTENDANCE_EXCEPTION_TYPES.map((type) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}
              </select>
            </Field>
            <Field label="Occurred on">
              <input
                className={inputClass}
                type="date"
                value={form.occurredDate}
                onChange={(event) => setForm({ ...form, occurredDate: event.target.value })}
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Reason">
                <textarea
                  className={inputClass}
                  rows={2}
                  value={form.reason}
                  onChange={(event) => setForm({ ...form, reason: event.target.value })}
                  minLength={3}
                  maxLength={1000}
                  required
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={createException.isPending}>
                {createException.isPending ? 'Submitting…' : 'Record exception'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <div className="mb-5 max-w-xs">
          <Field label="Status">
            <select
              className={inputClass}
              value={statusFilter}
              onChange={(event) => { setStatusFilter(event.target.value as AttendanceExceptionStatus | ''); setPage(1); }}
            >
              <option value="">All statuses</option>
              {ATTENDANCE_EXCEPTION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
        </div>

        {exceptions.isLoading ? <Loading /> : null}
        {exceptions.isError ? <ErrorBlock message={exceptions.error.message} /> : null}
        {exceptions.data?.items.length === 0 ? <EmptyState message="No attendance exceptions match your filters" /> : null}
        {exceptions.data && exceptions.data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr><th>Employee</th><th>Type</th><th>Occurred</th><th>Status</th><th>Reason</th><th>Decision</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {exceptions.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="font-medium text-slate-900">{item.employeeId}</td>
                      <td>{item.exceptionType.replaceAll('_', ' ')}</td>
                      <td>{formatDateTime(item.occurredAt)}</td>
                      <td><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                      <td>{item.reason}</td>
                      <td>
                        {item.decidedByUserId ? (
                          <span>
                            {item.decidedByUserId} · {formatDateTime(item.decidedAt)}
                            {item.decisionNote ? <span className="block text-xs text-slate-500">{item.decisionNote}</span> : null}
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        {canApprove && item.status === 'PENDING' ? (
                          <button
                            type="button"
                            className="text-brand-600 hover:underline"
                            onClick={() => { setDecisionId(item.id); setDecision('APPROVED'); setDecisionNote(''); }}
                          >
                            Decide
                          </button>
                        ) : <span className="text-slate-400">—</span>}
                        {decisionId === item.id ? (
                          <form onSubmit={(event) => submitDecision(event, item.id)} className="mt-2 space-y-2">
                            <Field label="Decision">
                              <select className={inputClass} value={decision} onChange={(event) => setDecision(event.target.value as Decision)}>
                                <option value="APPROVED">Approved</option>
                                <option value="REJECTED">Rejected</option>
                              </select>
                            </Field>
                            <Field label="Note (optional)">
                              <input
                                className={inputClass}
                                value={decisionNote}
                                onChange={(event) => setDecisionNote(event.target.value)}
                                maxLength={500}
                              />
                            </Field>
                            <div className="flex gap-2">
                              <Button type="submit" disabled={decideException.isPending}>Submit</Button>
                              <Button type="button" variant="secondary" onClick={() => setDecisionId('')}>Close</Button>
                            </div>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={20} total={exceptions.data.total} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}
