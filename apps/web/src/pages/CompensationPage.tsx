import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COMPENSATION_STATUSES,
  COMPENSATION_TYPES,
  type CompensationRecordDto,
  type CompensationStatus,
  type CompensationType,
  type Paginated,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination, toneForStatus,
} from '../components/ui';
import { formatDate } from '../format';

interface CompensationForm {
  employeeId: string;
  componentType: CompensationType;
  currency: string;
  amount: string;
  effectiveDate: string;
  endDate: string;
  status: CompensationStatus;
  note: string;
}

function emptyForm(): CompensationForm {
  return {
    employeeId: '',
    componentType: 'SALARY',
    currency: 'NGN',
    amount: '',
    effectiveDate: '',
    endDate: '',
    status: 'DRAFT',
    note: '',
  };
}

export default function CompensationPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canView = hasPermission('compensation.view');
  const canManage = hasPermission('compensation.manage');
  const [page, setPage] = useState(1);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<CompensationStatus | ''>('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CompensationForm>(emptyForm);
  const [error, setError] = useState('');

  const records = useQuery({
    queryKey: ['compensation', { page, employeeFilter, statusFilter }],
    enabled: canView,
    queryFn: () =>
      api<Paginated<CompensationRecordDto>>(`/compensation${qs({ page, pageSize: 20, employeeId: employeeFilter, status: statusFilter })}`),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['compensation'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createRecord = useMutation({
    mutationFn: (input: CompensationForm) =>
      api<CompensationRecordDto>('/compensation', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: input.employeeId.trim(),
          componentType: input.componentType,
          currency: input.currency.trim().toUpperCase(),
          amount: Number(input.amount),
          effectiveDate: input.effectiveDate,
          ...(input.endDate ? { endDate: input.endDate } : {}),
          status: input.status,
          ...(input.note.trim() ? { note: input.note.trim() } : {}),
        }),
      }),
    onSuccess: () => {
      setForm(emptyForm());
      setShowCreate(false);
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  const archiveRecord = useMutation({
    mutationFn: (id: string) => api<CompensationRecordDto>(`/compensation/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setError('');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });

  function submitCreate(event: FormEvent) {
    event.preventDefault();
    setError('');
    const amount = Number(form.amount);
    const currency = form.currency.trim().toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Amount must be greater than zero');
      return;
    }
    if (currency.length !== 3) {
      setError('Currency must be a 3-letter code');
      return;
    }
    if (form.endDate && form.endDate < form.effectiveDate) {
      setError('End date must be on or after the effective date');
      return;
    }
    createRecord.mutate(form);
  }

  if (!canView) {
    return <ErrorBlock message="You do not have permission to view compensation records." />;
  }

  return (
    <>
      <PageHeader
        title="Compensation"
        subtitle="Salary components, allowances and pay adjustments"
        actions={canManage ? <Button onClick={() => setShowCreate((value) => !value)}>New record</Button> : null}
      />
      {error ? <ErrorBlock message={error} /> : null}

      {showCreate && canManage ? (
        <Card title="New compensation record" className="mb-6">
          <form onSubmit={submitCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Employee ID" hint="Paste the employee UUID.">
              <input className={inputClass} value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required />
            </Field>
            <Field label="Component type">
              <select
                className={inputClass}
                value={form.componentType}
                onChange={(event) => setForm({ ...form, componentType: event.target.value as CompensationType })}
              >
                {COMPENSATION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as CompensationStatus })}
              >
                {COMPENSATION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            </Field>
            <Field label="Currency">
              <input
                className={inputClass}
                value={form.currency}
                onChange={(event) => setForm({ ...form, currency: event.target.value })}
                maxLength={3}
                required
              />
            </Field>
            <Field label="Amount">
              <input
                className={inputClass}
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
                required
              />
            </Field>
            <Field label="Effective date">
              <input
                className={inputClass}
                type="date"
                value={form.effectiveDate}
                onChange={(event) => setForm({ ...form, effectiveDate: event.target.value })}
                required
              />
            </Field>
            <Field label="End date (optional)">
              <input
                className={inputClass}
                type="date"
                value={form.endDate}
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
              />
            </Field>
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Note (optional)">
                <textarea
                  className={inputClass}
                  rows={2}
                  value={form.note}
                  onChange={(event) => setForm({ ...form, note: event.target.value })}
                  maxLength={1000}
                />
              </Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={createRecord.isPending}>
                {createRecord.isPending ? 'Saving…' : 'Create record'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <Field label="Employee ID">
            <input
              className={inputClass}
              value={employeeFilter}
              onChange={(event) => { setEmployeeFilter(event.target.value); setPage(1); }}
              placeholder="Filter by employee UUID"
            />
          </Field>
          <Field label="Status">
            <select
              className={inputClass}
              value={statusFilter}
              onChange={(event) => { setStatusFilter(event.target.value as CompensationStatus | ''); setPage(1); }}
            >
              <option value="">All statuses</option>
              {COMPENSATION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
        </div>

        {records.isLoading ? <Loading /> : null}
        {records.isError ? <ErrorBlock message={records.error.message} /> : null}
        {records.data?.items.length === 0 ? <EmptyState message="No compensation records match your filters" /> : null}
        {records.data && records.data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Employee</th><th>Component</th><th>Amount</th><th>Effective</th><th>End</th><th>Status</th><th>Note</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data.items.map((record) => (
                    <tr key={record.id}>
                      <td className="font-medium text-slate-900">{record.employeeId}</td>
                      <td>{record.componentType}</td>
                      <td>{record.currency} {record.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                      <td>{formatDate(record.effectiveDate)}</td>
                      <td>{formatDate(record.endDate)}</td>
                      <td><Badge tone={toneForStatus(record.status)}>{record.status}</Badge></td>
                      <td>{record.note ?? '—'}</td>
                      <td>
                        {canManage && record.status !== 'ARCHIVED' ? (
                          <button
                            type="button"
                            className="text-rose-600 hover:underline"
                            disabled={archiveRecord.isPending}
                            onClick={() => archiveRecord.mutate(record.id)}
                          >
                            Archive
                          </button>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={20} total={records.data.total} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}
