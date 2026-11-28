import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ASSET_RETURN_STATUSES,
  EXIT_CLEARANCE_STATUSES,
  EXIT_TASK_STATUSES,
  EXIT_TASK_TYPES,
  type AssetReturnDto,
  type ExitClearanceDto,
  type ExitTaskDto,
  type Paginated,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination, toneForStatus,
} from '../components/ui';
import { formatDate, formatDateTime } from '../format';

type Tone = 'slate' | 'green' | 'amber' | 'red' | 'blue';
type EmployeeOption = { id: string; staffNumber: string; fullName: string };

function label(value: string): string {
  return value.replaceAll('_', ' ');
}

function tone(status: string): Tone {
  if (['COMPLETED', 'RETURNED'].includes(status)) return 'green';
  if (['CANCELLED', 'BLOCKED', 'DAMAGED', 'LOST'].includes(status)) return 'red';
  return toneForStatus(status) as Tone;
}

function StatusNoteEditor({
  title,
  value,
  note,
  statuses,
  canManage,
  onSave,
}: {
  title: string;
  value: string;
  note: string | null;
  statuses: readonly string[];
  canManage: boolean;
  onSave: (status: string, note?: string) => void;
}) {
  const [status, setStatus] = useState(value);
  const [noteText, setNoteText] = useState(note ?? '');
  const changed = status !== value || noteText !== (note ?? '');

  return (
    <div className="flex flex-wrap items-center gap-2 py-1.5">
      <span className="w-32 shrink-0 text-sm font-medium text-slate-700">{title}</span>
      <select
        className="rounded border border-slate-300 px-2 py-1 text-xs"
        value={status}
        disabled={!canManage}
        onChange={(event) => setStatus(event.target.value)}
        aria-label={`${title} status`}
      >
        {statuses.map((item) => <option key={item} value={item}>{label(item)}</option>)}
      </select>
      <input
        className="min-w-[10rem] flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
        value={noteText}
        disabled={!canManage}
        onChange={(event) => setNoteText(event.target.value)}
        placeholder="Note"
        aria-label={`${title} note`}
      />
      {canManage ? (
        <Button variant="secondary" onClick={() => onSave(status, noteText.trim() || undefined)} disabled={!changed}>
          Save
        </Button>
      ) : null}
    </div>
  );
}

export default function ExitPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canView = hasPermission('exit.view');
  const canManage = hasPermission('exit.manage');
  const [clearancePage, setClearancePage] = useState(1);
  const [assetPage, setAssetPage] = useState(1);
  const [clearanceStatus, setClearanceStatus] = useState('');
  const [assetStatus, setAssetStatus] = useState('');
  const [showClearance, setShowClearance] = useState(false);
  const [showAsset, setShowAsset] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [lastWorkingDay, setLastWorkingDay] = useState('');
  const [clearanceNote, setClearanceNote] = useState('');
  const [assetEmployeeId, setAssetEmployeeId] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetNote, setAssetNote] = useState('');
  const [taskTargetId, setTaskTargetId] = useState('');
  const [taskType, setTaskType] = useState<string>(EXIT_TASK_TYPES[0] ?? 'ASSET_RETURN');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [taskNote, setTaskNote] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const clearances = useQuery({
    queryKey: ['exit', 'clearances', clearancePage, clearanceStatus],
    enabled: canView,
    queryFn: () => api<Paginated<ExitClearanceDto>>(`/exit/clearances${qs({ page: clearancePage, pageSize: 20, status: clearanceStatus })}`),
  });
  const assets = useQuery({
    queryKey: ['exit', 'assets', assetPage, assetStatus],
    enabled: canView,
    queryFn: () => api<Paginated<AssetReturnDto>>(`/exit/assets${qs({ page: assetPage, pageSize: 20, status: assetStatus })}`),
  });
  const employees = useQuery({
    queryKey: ['exit', 'employees'],
    enabled: canManage,
    queryFn: () => api<Paginated<EmployeeOption>>(`/employees${qs({ pageSize: 100 })}`).then((page) => page.items),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['exit'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createClearance = useMutation({
    mutationFn: (input: { employeeId: string; lastWorkingDay: string; note?: string }) =>
      api<ExitClearanceDto>('/exit/clearances', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowClearance(false);
      setEmployeeId('');
      setLastWorkingDay('');
      setClearanceNote('');
      setMessage('Exit clearance created.');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const createTask = useMutation({
    mutationFn: (input: { clearanceId: string; taskType: string; ownerUserId?: string; note?: string }) =>
      api<ExitTaskDto>(`/exit/clearances/${input.clearanceId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          clearanceId: input.clearanceId,
          taskType: input.taskType,
          ownerUserId: input.ownerUserId,
          note: input.note,
        }),
      }),
    onSuccess: () => {
      setTaskTargetId('');
      setOwnerUserId('');
      setTaskNote('');
      setMessage('Task added.');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const updateTask = useMutation({
    mutationFn: (input: { id: string; status: string; note?: string }) =>
      api<ExitTaskDto>(`/exit/tasks/${input.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: input.status, note: input.note }),
      }),
    onSuccess: () => { setMessage('Task updated.'); invalidate(); },
    onError: (caught: Error) => setError(caught.message),
  });
  const createAsset = useMutation({
    mutationFn: (input: { employeeId: string; assetTag: string; assetName: string; note?: string }) =>
      api<AssetReturnDto>('/exit/assets', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowAsset(false);
      setAssetEmployeeId('');
      setAssetTag('');
      setAssetName('');
      setAssetNote('');
      setMessage('Asset return recorded.');
      invalidate();
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const updateAsset = useMutation({
    mutationFn: (input: { id: string; status: string; note?: string }) =>
      api<AssetReturnDto>(`/exit/assets/${input.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: input.status, note: input.note }),
      }),
    onSuccess: () => { setMessage('Asset return updated.'); invalidate(); },
    onError: (caught: Error) => setError(caught.message),
  });

  function employeeLabel(id: string): string {
    const employee = employees.data?.find((item) => item.id === id);
    return employee ? `${employee.staffNumber} — ${employee.fullName}` : id;
  }

  function openTaskForm(id: string) {
    setTaskTargetId(id);
    setTaskType(EXIT_TASK_TYPES[0] ?? 'ASSET_RETURN');
    setOwnerUserId('');
    setTaskNote('');
  }

  function submitClearance(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    createClearance.mutate({ employeeId, lastWorkingDay, note: clearanceNote.trim() || undefined });
  }

  function submitTask(event: FormEvent, id: string) {
    event.preventDefault();
    setError('');
    setMessage('');
    createTask.mutate({ clearanceId: id, taskType, ownerUserId: ownerUserId || undefined, note: taskNote.trim() || undefined });
  }

  function submitAsset(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    createAsset.mutate({ employeeId: assetEmployeeId, assetTag, assetName, note: assetNote.trim() || undefined });
  }

  if (!canView) return <ErrorBlock message="Your role does not include permission to view exit records." />;

  return (
    <>
      <PageHeader
        title="Exit management"
        subtitle="Clearance workflows and asset returns"
        actions={
          canManage ? (
            <>
              <Button variant="secondary" onClick={() => setShowClearance((value) => !value)}>New clearance</Button>
              <Button onClick={() => setShowAsset((value) => !value)}>Record asset</Button>
            </>
          ) : null
        }
      />
      {error ? <ErrorBlock message={error} /> : null}
      {message ? <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div> : null}

      {showClearance && canManage ? (
        <Card title="New exit clearance" className="mb-6">
          <form onSubmit={submitClearance} className="grid gap-4 sm:grid-cols-4">
            <Field label="Employee">
              <select className={inputClass} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required>
                <option value="">Select employee</option>
                {(employees.data ?? []).map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.staffNumber} — {employee.fullName}</option>
                ))}
              </select>
            </Field>
            <Field label="Last working day">
              <input className={inputClass} type="date" value={lastWorkingDay} onChange={(event) => setLastWorkingDay(event.target.value)} required />
            </Field>
            <Field label="Note">
              <input className={inputClass} value={clearanceNote} onChange={(event) => setClearanceNote(event.target.value)} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={createClearance.isPending || !employeeId}>Create clearance</Button>
            </div>
          </form>
        </Card>
      ) : null}

      {showAsset && canManage ? (
        <Card title="Record asset return" className="mb-6">
          <form onSubmit={submitAsset} className="grid gap-4 sm:grid-cols-5">
            <Field label="Employee">
              <select className={inputClass} value={assetEmployeeId} onChange={(event) => setAssetEmployeeId(event.target.value)} required>
                <option value="">Select employee</option>
                {(employees.data ?? []).map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.staffNumber} — {employee.fullName}</option>
                ))}
              </select>
            </Field>
            <Field label="Asset tag"><input className={inputClass} value={assetTag} onChange={(event) => setAssetTag(event.target.value)} minLength={2} required /></Field>
            <Field label="Asset name"><input className={inputClass} value={assetName} onChange={(event) => setAssetName(event.target.value)} required /></Field>
            <Field label="Note"><input className={inputClass} value={assetNote} onChange={(event) => setAssetNote(event.target.value)} /></Field>
            <div className="flex items-end">
              <Button type="submit" disabled={createAsset.isPending || !assetEmployeeId}>Record asset</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card title="Exit clearances">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Status">
            <select
              className={inputClass}
              value={clearanceStatus}
              onChange={(event) => { setClearanceStatus(event.target.value); setClearancePage(1); }}
            >
              <option value="">All statuses</option>
              {EXIT_CLEARANCE_STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
            </select>
          </Field>
        </div>
        {clearances.isLoading ? <Loading /> : null}
        {clearances.isError ? <ErrorBlock message={clearances.error.message} /> : null}
        {!clearances.isLoading && !clearances.isError && clearances.data?.items.length === 0 ? (
          <EmptyState message="No exit clearances found" />
        ) : null}
        {(clearances.data?.items ?? []).map((clearance) => (
          <div key={clearance.id} className="mb-4 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{employeeLabel(clearance.employeeId)}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Last working day {formatDate(clearance.lastWorkingDay)} · Created {formatDateTime(clearance.createdAt)}
                </p>
                {clearance.note ? <p className="mt-1 text-sm text-slate-600">{clearance.note}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={tone(clearance.status)}>{label(clearance.status)}</Badge>
                {canManage ? (
                  <Button variant="secondary" onClick={() => openTaskForm(clearance.id)}>Add task</Button>
                ) : null}
              </div>
            </div>
            {taskTargetId === clearance.id && canManage ? (
              <form onSubmit={(event) => submitTask(event, clearance.id)} className="mt-3 grid gap-3 sm:grid-cols-4">
                <Field label="Task type">
                  <select className={inputClass} value={taskType} onChange={(event) => setTaskType(event.target.value)} required>
                    {EXIT_TASK_TYPES.map((item) => <option key={item} value={item}>{label(item)}</option>)}
                  </select>
                </Field>
                <Field label="Owner user ID">
                  <input className={inputClass} value={ownerUserId} onChange={(event) => setOwnerUserId(event.target.value)} placeholder="Optional UUID" />
                </Field>
                <Field label="Note"><input className={inputClass} value={taskNote} onChange={(event) => setTaskNote(event.target.value)} /></Field>
                <div className="flex items-end gap-2">
                  <Button type="submit" disabled={createTask.isPending}>Add task</Button>
                  <Button type="button" variant="secondary" onClick={() => setTaskTargetId('')}>Close</Button>
                </div>
              </form>
            ) : null}
            <div className="mt-3 border-t border-slate-100">
              {clearance.tasks.length === 0 ? (
                <p className="py-2 text-xs text-slate-400">No clearance tasks recorded.</p>
              ) : clearance.tasks.map((task) => (
                <StatusNoteEditor
                  key={task.id}
                  title={`${label(task.taskType)}${task.ownerUserId ? ` · ${task.ownerUserId}` : ''}`}
                  value={task.status}
                  note={task.note}
                  statuses={EXIT_TASK_STATUSES}
                  canManage={canManage}
                  onSave={(status, note) => updateTask.mutate({ id: task.id, status, note })}
                />
              ))}
            </div>
          </div>
        ))}
        {(clearances.data?.total ?? 0) > 0 ? (
          <Pagination page={clearancePage} pageSize={20} total={clearances.data?.total ?? 0} onPage={setClearancePage} />
        ) : null}
      </Card>

      <Card title="Asset returns" className="mt-6">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Status">
            <select
              className={inputClass}
              value={assetStatus}
              onChange={(event) => { setAssetStatus(event.target.value); setAssetPage(1); }}
            >
              <option value="">All statuses</option>
              {ASSET_RETURN_STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
            </select>
          </Field>
        </div>
        {assets.isLoading ? <Loading /> : null}
        {assets.isError ? <ErrorBlock message={assets.error.message} /> : null}
        {!assets.isLoading && !assets.isError && assets.data?.items.length === 0 ? (
          <EmptyState message="No asset returns found" />
        ) : null}
        {(assets.data?.items ?? []).length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Employee</th><th>Asset</th><th>Status</th><th>Returned</th><th>Update</th></tr></thead>
                <tbody>
                  {(assets.data?.items ?? []).map((asset) => (
                    <tr key={asset.id}>
                      <td>{employeeLabel(asset.employeeId)}</td>
                      <td className="font-medium">{asset.assetName}<span className="block text-xs text-slate-400">{asset.assetTag}</span></td>
                      <td><Badge tone={tone(asset.status)}>{label(asset.status)}</Badge></td>
                      <td>{formatDateTime(asset.returnedAt)}</td>
                      <td>
                        <StatusNoteEditor
                          title="Status"
                          value={asset.status}
                          note={asset.note}
                          statuses={ASSET_RETURN_STATUSES}
                          canManage={canManage}
                          onSave={(status, note) => updateAsset.mutate({ id: asset.id, status, note })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={assetPage} pageSize={20} total={assets.data?.total ?? 0} onPage={setAssetPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}
