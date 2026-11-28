import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EXPORT_FORMATS,
  EXPORT_FREQUENCIES,
  POLICY_STATUSES,
  SUCCESSION_RISKS,
  SUCCESSION_READINESS,
  type Paginated,
  type PolicyDocumentDto,
  type ScheduledExportDto,
  type SuccessionPlanDto,
  type WorkforceForecastDto,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import { Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination } from '../components/ui';
import { formatDateTime } from '../format';

type TabKey = 'forecast' | 'succession' | 'policy' | 'exports';
type Tone = 'slate' | 'green' | 'amber' | 'red' | 'blue';
type PolicySearchResult = PolicyDocumentDto & { excerpt: string };

function badgeTone(value: string): Tone {
  if (['PUBLISHED', 'SUCCESS', 'READY_NOW', 'ACTIVE'].includes(value)) return 'green';
  if (['DRAFT', 'PENDING', 'READY_IN_1_YEAR', 'READY_IN_2_YEARS', 'MEDIUM'].includes(value)) return 'amber';
  if (['ARCHIVED', 'FAILED', 'HIGH', 'DEVELOPING'].includes(value)) return 'red';
  return 'slate';
}

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <Card>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-semibold text-slate-900">{value}</p>
      {note ? <p className="mt-1 text-xs text-slate-400">{note}</p> : null}
    </Card>
  );
}

export default function AnalyticsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canAnalytics = hasPermission('analytics.view');
  const canSuccessionView = hasPermission('succession.view');
  const canSuccessionManage = hasPermission('succession.manage');
  const canPolicyView = hasPermission('policy.view');
  const canPolicyManage = hasPermission('policy.manage');
  const canExportView = hasPermission('export.schedule.view');
  const canExportManage = hasPermission('export.schedule.manage');
  const [tab, setTab] = useState<TabKey>('forecast');
  const [horizonMonths, setHorizonMonths] = useState('6');
  const [unitId, setUnitId] = useState('');
  const [successionPage, setSuccessionPage] = useState(1);
  const [policyPage, setPolicyPage] = useState(1);
  const [exportPage, setExportPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [showSuccession, setShowSuccession] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [positionId, setPositionId] = useState('');
  const [successionEmployeeId, setSuccessionEmployeeId] = useState('');
  const [readiness, setReadiness] = useState<string>(SUCCESSION_READINESS[0] ?? 'READY_NOW');
  const [risk, setRisk] = useState<string>(SUCCESSION_RISKS[0] ?? 'LOW');
  const [successionNote, setSuccessionNote] = useState('');
  const [policyTitle, setPolicyTitle] = useState('');
  const [policyCategory, setPolicyCategory] = useState('');
  const [policyBody, setPolicyBody] = useState('');
  const [policyVersion, setPolicyVersion] = useState('');
  const [policyDraftStatus, setPolicyDraftStatus] = useState<string>(POLICY_STATUSES[0] ?? 'DRAFT');
  const [exportName, setExportName] = useState('');
  const [reportType, setReportType] = useState('workforce');
  const [format, setFormat] = useState<string>(EXPORT_FORMATS[0] ?? 'CSV');
  const [frequency, setFrequency] = useState<string>(EXPORT_FREQUENCIES[0] ?? 'DAILY');
  const [nextRunAt, setNextRunAt] = useState('');
  const [recipientEmails, setRecipientEmails] = useState('');
  const [exportEnabled, setExportEnabled] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const tabs: { key: TabKey; label: string; visible: boolean }[] = [
    { key: 'forecast', label: 'Workforce forecast', visible: canAnalytics },
    { key: 'succession', label: 'Succession', visible: canSuccessionView },
    { key: 'policy', label: 'Policy assistant', visible: canPolicyView },
    { key: 'exports', label: 'Scheduled exports', visible: canExportView },
  ];
  const availableTabs = tabs.filter((item) => item.visible);
  const activeTab: TabKey = availableTabs.some((item) => item.key === tab)
    ? tab
    : availableTabs[0]?.key ?? 'forecast';

  const units = useQuery({
    queryKey: ['analytics', 'units'],
    enabled: canAnalytics && activeTab === 'forecast' && hasPermission('org.view'),
    queryFn: () => api<Paginated<{ id: string; name: string }>>(`/org/units${qs({ pageSize: 100 })}`).then((page) => page.items),
  });
  const forecast = useQuery({
    queryKey: ['analytics', 'forecast', horizonMonths, unitId],
    enabled: canAnalytics && activeTab === 'forecast',
    queryFn: () => api<WorkforceForecastDto>(`/analytics/workforce-forecast${qs({ horizonMonths: Number(horizonMonths) || 6, unitId })}`),
  });
  const successionPlans = useQuery({
    queryKey: ['succession', 'plans', successionPage],
    enabled: canSuccessionView && activeTab === 'succession',
    queryFn: () => api<Paginated<SuccessionPlanDto>>(`/succession${qs({ page: successionPage, pageSize: 20 })}`),
  });
  const policyResults = useQuery({
    queryKey: ['policy', 'assistant', search],
    enabled: canPolicyView && activeTab === 'policy' && search.length > 0,
    queryFn: () => api<PolicySearchResult[]>(`/policy/search${qs({ q: search })}`),
  });
  const policies = useQuery({
    queryKey: ['policy', 'documents', policyPage],
    enabled: canPolicyView && activeTab === 'policy',
    queryFn: () => api<Paginated<PolicyDocumentDto>>(`/policy${qs({ page: policyPage, pageSize: 20 })}`),
  });
  const scheduledExports = useQuery({
    queryKey: ['exports', 'schedules', exportPage],
    enabled: canExportView && activeTab === 'exports',
    queryFn: () => api<Paginated<ScheduledExportDto>>(`/exports/schedules${qs({ page: exportPage, pageSize: 20 })}`),
  });

  const invalidate = (key: string) => {
    void queryClient.invalidateQueries({ queryKey: [key] });
  };

  const createSuccession = useMutation({
    mutationFn: (input: { positionId: string; employeeId: string; readiness: string; risk: string; note?: string }) =>
      api<SuccessionPlanDto>('/succession', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowSuccession(false);
      setPositionId('');
      setSuccessionEmployeeId('');
      setSuccessionNote('');
      setMessage('Succession plan created.');
      invalidate('succession');
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const archiveSuccession = useMutation({
    mutationFn: (id: string) => api<SuccessionPlanDto>(`/succession/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setMessage('Succession plan archived.'); invalidate('succession'); },
    onError: (caught: Error) => setError(caught.message),
  });
  const createPolicy = useMutation({
    mutationFn: (input: { title: string; category: string; body: string; version: string; status: string }) =>
      api<PolicyDocumentDto>('/policy', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowPolicy(false);
      setPolicyTitle('');
      setPolicyCategory('');
      setPolicyBody('');
      setPolicyVersion('');
      setMessage('Policy document created.');
      invalidate('policy');
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const changePolicyStatus = useMutation({
    mutationFn: (input: { id: string; status: string }) =>
      api<PolicyDocumentDto>(`/policy/${input.id}`, { method: 'PATCH', body: JSON.stringify({ status: input.status }) }),
    onSuccess: () => { setMessage('Policy status updated.'); invalidate('policy'); },
    onError: (caught: Error) => setError(caught.message),
  });
  const createExport = useMutation({
    mutationFn: (input: {
      name: string; reportType: string; format: string; frequency: string; nextRunAt: string;
      recipientEmails: string[]; enabled: boolean;
    }) => api<ScheduledExportDto>('/exports/schedules', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowExport(false);
      setExportName('');
      setReportType('workforce');
      setNextRunAt('');
      setRecipientEmails('');
      setMessage('Scheduled export created.');
      invalidate('exports');
    },
    onError: (caught: Error) => setError(caught.message),
  });
  const runExport = useMutation({
    mutationFn: (id: string) => api<ScheduledExportDto>(`/exports/schedules/${id}/run`, { method: 'POST', body: '{}' }),
    onSuccess: () => { setMessage('Export run recorded.'); invalidate('exports'); },
    onError: (caught: Error) => setError(caught.message),
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchDraft.trim());
  }

  function submitSuccession(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    createSuccession.mutate({
      positionId,
      employeeId: successionEmployeeId,
      readiness,
      risk,
      note: successionNote.trim() || undefined,
    });
  }

  function submitPolicy(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    createPolicy.mutate({
      title: policyTitle,
      category: policyCategory,
      body: policyBody,
      version: policyVersion,
      status: policyDraftStatus,
    });
  }

  function submitExport(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    const parsed = new Date(nextRunAt);
    if (!nextRunAt || Number.isNaN(parsed.getTime())) {
      setError('Choose a valid next run time.');
      return;
    }
    createExport.mutate({
      name: exportName,
      reportType,
      format,
      frequency,
      nextRunAt: parsed.toISOString(),
      recipientEmails: recipientEmails.split(',').map((item) => item.trim()).filter(Boolean),
      enabled: exportEnabled,
    });
  }

  if (availableTabs.length === 0) {
    return <ErrorBlock message="Your role does not include access to analytics features." />;
  }

  return (
    <>
      <PageHeader title="Analytics & governance" subtitle="Forecasts, succession plans, policies and scheduled exports" />
      <div role="tablist" aria-label="Analytics sections" className="mb-5 flex flex-wrap gap-2">
        {availableTabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={activeTab === item.key}
            onClick={() => setTab(item.key)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              activeTab === item.key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error ? <ErrorBlock message={error} /> : null}
      {message ? <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div> : null}

      {activeTab === 'forecast' ? (
        <>
          <Card title="Forecast parameters" className="mb-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Horizon (months)">
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={24}
                  value={horizonMonths}
                  onChange={(event) => setHorizonMonths(event.target.value)}
                />
              </Field>
              <Field label="Organizational unit" hint="Optional UUID; leave blank for all units in scope.">
                <input className={inputClass} list="analytics-unit-options" value={unitId} onChange={(event) => setUnitId(event.target.value)} placeholder="All units" />
                <datalist id="analytics-unit-options">
                  {(units.data ?? []).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </datalist>
              </Field>
              <div className="flex items-end sm:col-span-2">
                <p className="text-xs text-slate-500">Each forecast is stored as an auditable snapshot.</p>
              </div>
            </div>
          </Card>
          {forecast.isLoading ? <Loading label="Generating forecast…" /> : null}
          {forecast.isError ? <ErrorBlock message={forecast.error.message} /> : null}
          {forecast.data ? (
            <>
              <div className="grid-cards mb-5">
                <Stat label="Current headcount" value={forecast.data.currentHeadcount} />
                <Stat
                  label={`Projected in ${forecast.data.horizonMonths} months`}
                  value={forecast.data.projectedHeadcount}
                  note={`${forecast.data.changePercent >= 0 ? '+' : ''}${forecast.data.changePercent}% change`}
                />
                <Stat label="Scope" value={forecast.data.unitName ?? 'Institution'} note={forecast.data.unitId ?? 'All units in scope'} />
                <Stat label="Generated" value={formatDateTime(forecast.data.generatedAt)} note={`Snapshot ${forecast.data.snapshotId.slice(0, 8)}`} />
              </div>
              <Card title="Forecast by unit">
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Unit</th><th>Current</th><th>Projected</th><th>Change</th></tr></thead>
                    <tbody>
                      {forecast.data.byUnit.map((unit) => (
                        <tr key={unit.unitId}>
                          <td className="font-medium">{unit.unitName}</td>
                          <td>{unit.currentHeadcount}</td>
                          <td>{unit.projectedHeadcount}</td>
                          <td>{unit.projectedHeadcount - unit.currentHeadcount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {forecast.data.byUnit.length === 0 ? <EmptyState message="No active units in scope" /> : null}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      {activeTab === 'succession' ? (
        <>
          {canSuccessionManage && showSuccession ? (
            <Card title="New succession plan" className="mb-5">
              <form onSubmit={submitSuccession} className="grid gap-4 sm:grid-cols-5">
                <Field label="Position"><input className={inputClass} value={positionId} onChange={(event) => setPositionId(event.target.value)} placeholder="Position UUID" required /></Field>
                <Field label="Employee"><input className={inputClass} value={successionEmployeeId} onChange={(event) => setSuccessionEmployeeId(event.target.value)} placeholder="Employee UUID" required /></Field>
                <Field label="Readiness">
                  <select className={inputClass} value={readiness} onChange={(event) => setReadiness(event.target.value)}>
                    {SUCCESSION_READINESS.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
                  </select>
                </Field>
                <Field label="Risk">
                  <select className={inputClass} value={risk} onChange={(event) => setRisk(event.target.value)}>
                    {SUCCESSION_RISKS.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Note"><input className={inputClass} value={successionNote} onChange={(event) => setSuccessionNote(event.target.value)} /></Field>
                <div className="flex gap-2 sm:col-span-5">
                  <Button type="submit" disabled={createSuccession.isPending}>Create plan</Button>
                  <Button type="button" variant="secondary" onClick={() => setShowSuccession(false)}>Close</Button>
                </div>
              </form>
            </Card>
          ) : null}
          <PageHeader
            title="Succession plans"
            actions={canSuccessionManage ? <Button onClick={() => setShowSuccession((value) => !value)}>New plan</Button> : null}
          />
          <Card>
            {successionPlans.isLoading ? <Loading /> : null}
            {successionPlans.isError ? <ErrorBlock message={successionPlans.error.message} /> : null}
            {!successionPlans.isLoading && !successionPlans.isError && successionPlans.data?.items.length === 0 ? (
              <EmptyState message="No succession plans found" />
            ) : null}
            {(successionPlans.data?.items ?? []).length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Position</th><th>Employee</th><th>Readiness</th><th>Risk</th><th>Status</th><th>Updated</th><th>Actions</th></tr></thead>
                    <tbody>
                      {(successionPlans.data?.items ?? []).map((plan) => (
                        <tr key={plan.id}>
                          <td className="font-medium">{plan.positionId}</td>
                          <td>{plan.employeeId}</td>
                          <td><Badge tone={badgeTone(plan.readiness)}>{plan.readiness.replaceAll('_', ' ')}</Badge></td>
                          <td><Badge tone={badgeTone(plan.risk)}>{plan.risk}</Badge></td>
                          <td><Badge tone={badgeTone(plan.status)}>{plan.status}</Badge></td>
                          <td>{formatDateTime(plan.updatedAt)}</td>
                          <td>
                            <Button
                              variant="secondary"
                              disabled={!canSuccessionManage || archiveSuccession.isPending || plan.status === 'ARCHIVED'}
                              onClick={() => archiveSuccession.mutate(plan.id)}
                            >
                              Archive
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={successionPage} pageSize={20} total={successionPlans.data?.total ?? 0} onPage={setSuccessionPage} />
              </>
            ) : null}
          </Card>
        </>
      ) : null}

      {activeTab === 'policy' ? (
        <>
          <Card title="Policy assistant" className="mb-5">
            <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[18rem] flex-1">
                <Field label="Search published policies">
                  <input className={inputClass} value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="e.g. leave, probation, travel" />
                </Field>
              </div>
              <Button type="submit" disabled={policyResults.isFetching}>Search</Button>
            </form>
            {policyResults.isLoading ? <Loading /> : null}
            {policyResults.isError ? <ErrorBlock message={policyResults.error.message} /> : null}
            {search && !policyResults.isLoading && policyResults.data?.length === 0 ? (
              <div className="mt-3"><EmptyState message="No published policies matched your search" /></div>
            ) : null}
            {(policyResults.data ?? []).map((document) => (
              <div key={document.id} className="mt-3 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-slate-900">{document.title}</p>
                  <Badge tone={badgeTone(document.status)}>{document.status}</Badge>
                  <span className="text-xs text-slate-400">{document.category} · v{document.version}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{document.excerpt}</p>
              </div>
            ))}
          </Card>
          {canPolicyManage && showPolicy ? (
            <Card title="New policy document" className="mb-5">
              <form onSubmit={submitPolicy} className="grid gap-4 sm:grid-cols-4">
                <Field label="Title"><input className={inputClass} value={policyTitle} onChange={(event) => setPolicyTitle(event.target.value)} minLength={2} required /></Field>
                <Field label="Category"><input className={inputClass} value={policyCategory} onChange={(event) => setPolicyCategory(event.target.value)} minLength={2} required /></Field>
                <Field label="Version"><input className={inputClass} value={policyVersion} onChange={(event) => setPolicyVersion(event.target.value)} required /></Field>
                <Field label="Status">
                  <select className={inputClass} value={policyDraftStatus} onChange={(event) => setPolicyDraftStatus(event.target.value)}>
                    {POLICY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </Field>
                <div className="sm:col-span-4">
                  <Field label="Body"><textarea className={inputClass} rows={5} value={policyBody} onChange={(event) => setPolicyBody(event.target.value)} minLength={10} required /></Field>
                </div>
                <div className="flex gap-2 sm:col-span-4">
                  <Button type="submit" disabled={createPolicy.isPending}>Create policy</Button>
                  <Button type="button" variant="secondary" onClick={() => setShowPolicy(false)}>Close</Button>
                </div>
              </form>
            </Card>
          ) : null}
          <PageHeader
            title="Policy register"
            actions={canPolicyManage ? <Button onClick={() => setShowPolicy((value) => !value)}>New policy</Button> : null}
          />
          <Card>
            {policies.isLoading ? <Loading /> : null}
            {policies.isError ? <ErrorBlock message={policies.error.message} /> : null}
            {!policies.isLoading && !policies.isError && policies.data?.items.length === 0 ? (
              <EmptyState message="No policy documents found" />
            ) : null}
            {(policies.data?.items ?? []).length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Title</th><th>Category</th><th>Version</th><th>Status</th><th>Published</th><th>Set status</th></tr></thead>
                    <tbody>
                      {(policies.data?.items ?? []).map((document) => (
                        <tr key={document.id}>
                          <td className="font-medium">{document.title}</td>
                          <td>{document.category}</td>
                          <td>{document.version}</td>
                          <td><Badge tone={badgeTone(document.status)}>{document.status}</Badge></td>
                          <td>{formatDateTime(document.publishedAt)}</td>
                          <td>
                            <select
                              className="rounded border border-slate-300 px-2 py-1 text-xs"
                              value={document.status}
                              disabled={!canPolicyManage || changePolicyStatus.isPending}
                              onChange={(event) => changePolicyStatus.mutate({ id: document.id, status: event.target.value })}
                              aria-label={`Status for ${document.title}`}
                            >
                              {POLICY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={policyPage} pageSize={20} total={policies.data?.total ?? 0} onPage={setPolicyPage} />
              </>
            ) : null}
          </Card>
        </>
      ) : null}

      {activeTab === 'exports' ? (
        <>
          {canExportManage && showExport ? (
            <Card title="New scheduled export" className="mb-5">
              <form onSubmit={submitExport} className="grid gap-4 sm:grid-cols-4">
                <Field label="Name"><input className={inputClass} value={exportName} onChange={(event) => setExportName(event.target.value)} minLength={2} required /></Field>
                <Field label="Report type"><input className={inputClass} value={reportType} onChange={(event) => setReportType(event.target.value)} minLength={2} required /></Field>
                <Field label="Format">
                  <select className={inputClass} value={format} onChange={(event) => setFormat(event.target.value)}>
                    {EXPORT_FORMATS.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Frequency">
                  <select className={inputClass} value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                    {EXPORT_FREQUENCIES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Next run"><input className={inputClass} type="datetime-local" value={nextRunAt} onChange={(event) => setNextRunAt(event.target.value)} required /></Field>
                <Field label="Recipient emails" hint="Comma-separated">
                  <input className={inputClass} value={recipientEmails} onChange={(event) => setRecipientEmails(event.target.value)} placeholder="hr@example.edu, audit@example.edu" required />
                </Field>
                <Field label="Enabled">
                  <input type="checkbox" className="h-4 w-4" checked={exportEnabled} onChange={(event) => setExportEnabled(event.target.checked)} />
                </Field>
                <div className="flex items-end gap-2">
                  <Button type="submit" disabled={createExport.isPending}>Create schedule</Button>
                  <Button type="button" variant="secondary" onClick={() => setShowExport(false)}>Close</Button>
                </div>
              </form>
            </Card>
          ) : null}
          <PageHeader
            title="Scheduled exports"
            actions={canExportManage ? <Button onClick={() => setShowExport((value) => !value)}>New schedule</Button> : null}
          />
          <Card>
            {scheduledExports.isLoading ? <Loading /> : null}
            {scheduledExports.isError ? <ErrorBlock message={scheduledExports.error.message} /> : null}
            {!scheduledExports.isLoading && !scheduledExports.isError && scheduledExports.data?.items.length === 0 ? (
              <EmptyState message="No scheduled exports found" />
            ) : null}
            {(scheduledExports.data?.items ?? []).length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Name</th><th>Report</th><th>Schedule</th><th>Next run</th><th>Recipients</th><th>Last status</th><th>Actions</th></tr></thead>
                    <tbody>
                      {(scheduledExports.data?.items ?? []).map((schedule) => (
                        <tr key={schedule.id}>
                          <td className="font-medium">
                            {schedule.name}
                            <span className="block text-xs text-slate-400">{schedule.format} · {schedule.enabled ? 'Enabled' : 'Disabled'}</span>
                          </td>
                          <td>{schedule.reportType}</td>
                          <td>{schedule.frequency}</td>
                          <td>{formatDateTime(schedule.nextRunAt)}</td>
                          <td>{schedule.recipientEmails.join(', ')}</td>
                          <td>
                            <Badge tone={badgeTone(schedule.lastStatus)}>{schedule.lastStatus}</Badge>
                            <span className="mt-1 block text-xs text-slate-400">{formatDateTime(schedule.lastRunAt)}</span>
                          </td>
                          <td>
                            <Button
                              variant="secondary"
                              disabled={!canExportManage || runExport.isPending}
                              onClick={() => runExport.mutate(schedule.id)}
                            >
                              Run now
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={exportPage} pageSize={20} total={scheduledExports.data?.total ?? 0} onPage={setExportPage} />
              </>
            ) : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
