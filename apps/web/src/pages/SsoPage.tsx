import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEPROVISIONING_TRIGGERS,
  SSO_CONNECTION_STATUSES,
  SSO_PROVIDERS,
  deprovisionRequestSchema,
  deprovisioningRuleCreateSchema,
  ssoConnectionCreateSchema,
  ssoIdentityLinkCreateSchema,
  type DeprovisionResultDto,
  type DeprovisioningRuleDto,
  type Paginated,
  type SsoConnectionDto,
  type SsoIdentityLinkDto,
} from '@umu-hr/shared';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, inputClass, Loading, PageHeader, Pagination, toneForStatus,
} from '../components/ui';
import { formatDateTime } from '../format';

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : 'Invalid input';
}

function QueryNotice({ isLoading, error, empty }: { isLoading: boolean; error?: Error | null; empty?: boolean }) {
  return (
    <>
      {isLoading ? <Loading /> : null}
      {error ? <ErrorBlock message={error.message} /> : null}
      {empty ? <EmptyState message="No records found" /> : null}
    </>
  );
}

export default function SsoPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canView = hasPermission('sso.view');
  const canManage = hasPermission('sso.manage');
  const canDeprovision = canManage && hasPermission('user.manage');

  const [connectionPage, setConnectionPage] = useState(1);
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const [linkPage, setLinkPage] = useState(1);
  const [showConnectionForm, setShowConnectionForm] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');

  const [newProvider, setNewProvider] = useState<string>(SSO_PROVIDERS[0]);
  const [displayName, setDisplayName] = useState('');
  const [metadataUrl, setMetadataUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [issuer, setIssuer] = useState('');
  const [jwksUrl, setJwksUrl] = useState('');
  const [scopes, setScopes] = useState('');
  const [secretReference, setSecretReference] = useState('');
  const [newStatus, setNewStatus] = useState<string>(SSO_CONNECTION_STATUSES[0]);

  const [linkUserId, setLinkUserId] = useState('');
  const [linkConnectionId, setLinkConnectionId] = useState('');
  const [externalSubject, setExternalSubject] = useState('');

  const [ruleName, setRuleName] = useState('');
  const [trigger, setTrigger] = useState<string>(DEPROVISIONING_TRIGGERS[0]);
  const [revokeSessions, setRevokeSessions] = useState(true);
  const [revokeSsoLinks, setRevokeSsoLinks] = useState(true);
  const [ruleNote, setRuleNote] = useState('');

  const [deprovisionUserId, setDeprovisionUserId] = useState('');
  const [deprovisionReason, setDeprovisionReason] = useState('');

  const connections = useQuery({
    queryKey: ['sso', 'connections', { page: connectionPage, provider, status }],
    queryFn: () => api<Paginated<SsoConnectionDto>>(`/sso/connections${qs({
      page: connectionPage,
      pageSize: 20,
      provider: provider || undefined,
      status: status || undefined,
    })}`),
    enabled: canView,
  });
  const allConnections = useQuery({
    queryKey: ['sso', 'connections', 'all'],
    queryFn: () => api<Paginated<SsoConnectionDto>>(`/sso/connections${qs({ pageSize: 100 })}`),
    enabled: canView,
  });
  const links = useQuery({
    queryKey: ['sso', 'links', linkPage],
    queryFn: () => api<Paginated<SsoIdentityLinkDto>>(`/sso/links${qs({ page: linkPage, pageSize: 20 })}`),
    enabled: canView,
  });
  const rules = useQuery({
    queryKey: ['sso', 'deprovisioning-rules'],
    queryFn: () => api<DeprovisioningRuleDto[]>('/sso/deprovisioning-rules'),
    enabled: canView,
  });

  const invalidateConnections = () => {
    void queryClient.invalidateQueries({ queryKey: ['sso', 'connections'] });
  };
  const invalidateLinks = () => {
    void queryClient.invalidateQueries({ queryKey: ['sso', 'links'] });
  };

  const createConnection = useMutation({
    mutationFn: (input: unknown) => api<SsoConnectionDto>('/sso/connections', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowConnectionForm(false);
      setMessage('Connection created.');
      invalidateConnections();
    },
    onError: (caught: Error) => setActionError(caught.message),
  });
  const updateConnection = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      api<SsoConnectionDto>(`/sso/connections/${id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }),
    onSuccess: invalidateConnections,
    onError: (caught: Error) => setActionError(caught.message),
  });
  const disableConnection = useMutation({
    mutationFn: (id: string) => api<SsoConnectionDto>(`/sso/connections/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateConnections,
    onError: (caught: Error) => setActionError(caught.message),
  });
  const createLink = useMutation({
    mutationFn: (input: unknown) => api<SsoIdentityLinkDto>('/sso/links', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setShowLinkForm(false);
      setMessage('Identity link created.');
      invalidateLinks();
    },
    onError: (caught: Error) => setActionError(caught.message),
  });
  const revokeLink = useMutation({
    mutationFn: (id: string) => api<SsoIdentityLinkDto>(`/sso/links/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateLinks,
    onError: (caught: Error) => setActionError(caught.message),
  });
  const createRule = useMutation({
    mutationFn: (input: unknown) => api<DeprovisioningRuleDto>('/sso/deprovisioning-rules', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setMessage('Deprovisioning rule saved.');
      void queryClient.invalidateQueries({ queryKey: ['sso', 'deprovisioning-rules'] });
    },
    onError: (caught: Error) => setActionError(caught.message),
  });
  const deprovision = useMutation({
    mutationFn: (input: unknown) => api<DeprovisionResultDto>('/sso/deprovision', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: (result) => {
      setMessage(`Deprovisioned user: ${result.sessionsRevoked} sessions and ${result.ssoLinksRevoked} SSO links revoked.`);
      invalidateLinks();
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['session'] });
    },
    onError: (caught: Error) => setActionError(caught.message),
  });

  function submitConnection(event: FormEvent) {
    event.preventDefault();
    setActionError('');
    setMessage('');
    try {
      createConnection.mutate(ssoConnectionCreateSchema.parse({
        provider: newProvider,
        displayName,
        metadataUrl,
        clientId,
        issuer,
        jwksUrl: jwksUrl || undefined,
        scopes: scopes || undefined,
        secretReference,
        status: newStatus,
      }));
    } catch (caught) {
      setActionError(errorText(caught));
    }
  }

  function submitLink(event: FormEvent) {
    event.preventDefault();
    setActionError('');
    setMessage('');
    try {
      createLink.mutate(ssoIdentityLinkCreateSchema.parse({
        userId: linkUserId,
        connectionId: linkConnectionId,
        externalSubject,
      }));
    } catch (caught) {
      setActionError(errorText(caught));
    }
  }

  function submitRule(event: FormEvent) {
    event.preventDefault();
    setActionError('');
    setMessage('');
    try {
      createRule.mutate(deprovisioningRuleCreateSchema.parse({
        name: ruleName,
        trigger,
        revokeSessions,
        revokeSsoLinks,
        note: ruleNote || undefined,
      }));
    } catch (caught) {
      setActionError(errorText(caught));
    }
  }

  function submitDeprovision(event: FormEvent) {
    event.preventDefault();
    setActionError('');
    setMessage('');
    try {
      deprovision.mutate(deprovisionRequestSchema.parse({ userId: deprovisionUserId, reason: deprovisionReason }));
    } catch (caught) {
      setActionError(errorText(caught));
    }
  }

  if (!canView) {
    return (
      <>
        <PageHeader title="Single sign-on" subtitle="Connections, identity links and deprovisioning" />
        <ErrorBlock message="You do not have permission to view SSO settings." />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Single sign-on"
        subtitle="Connections, identity links and deprovisioning"
        actions={canManage ? (
          <>
            <Button variant="secondary" onClick={() => setShowConnectionForm((value) => !value)}>New connection</Button>
            <Button onClick={() => setShowLinkForm((value) => !value)}>New link</Button>
          </>
        ) : null}
      />
      {actionError ? <ErrorBlock message={actionError} /> : null}
      {message ? <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div> : null}

      <Card title="SSO connections">
        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <Field label="Provider">
            <select className={inputClass} value={provider} onChange={(event) => { setProvider(event.target.value); setConnectionPage(1); }}>
              <option value="">All providers</option>
              {SSO_PROVIDERS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputClass} value={status} onChange={(event) => { setStatus(event.target.value); setConnectionPage(1); }}>
              <option value="">All statuses</option>
              {SSO_CONNECTION_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
        </div>

        {canManage && showConnectionForm ? (
          <form onSubmit={submitConnection} className="mb-6 grid gap-4 sm:grid-cols-3">
            <Field label="Provider">
              <select className={inputClass} value={newProvider} onChange={(event) => setNewProvider(event.target.value)}>
                {SSO_PROVIDERS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="Display name"><input className={inputClass} value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></Field>
            <Field label="Status">
              <select className={inputClass} value={newStatus} onChange={(event) => setNewStatus(event.target.value)}>
                {SSO_CONNECTION_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="Metadata URL"><input className={inputClass} type="url" value={metadataUrl} onChange={(event) => setMetadataUrl(event.target.value)} required /></Field>
            <Field label="Client ID"><input className={inputClass} value={clientId} onChange={(event) => setClientId(event.target.value)} required /></Field>
            <Field label="Issuer"><input className={inputClass} value={issuer} onChange={(event) => setIssuer(event.target.value)} required /></Field>
            <Field label="JWKS URL (optional)"><input className={inputClass} type="url" value={jwksUrl} onChange={(event) => setJwksUrl(event.target.value)} /></Field>
            <Field label="Scopes (optional)"><input className={inputClass} value={scopes} onChange={(event) => setScopes(event.target.value)} /></Field>
            <Field label="Secret reference" hint="Name of the configured secret, not the secret value.">
              <input className={inputClass} value={secretReference} onChange={(event) => setSecretReference(event.target.value)} required />
            </Field>
            <div className="sm:col-span-3"><Button type="submit" disabled={createConnection.isPending}>Create connection</Button></div>
          </form>
        ) : null}

        <QueryNotice isLoading={connections.isLoading} error={connections.error} empty={connections.data?.items.length === 0} />
        {connections.data && connections.data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Provider</th><th>Name</th><th>Issuer</th><th>Secret</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {connections.data.items.map((connection) => (
                    <tr key={connection.id}>
                      <td>{connection.provider}</td>
                      <td className="font-medium">
                        {connection.displayName}
                        <span className="block text-xs text-slate-500">{connection.clientId}</span>
                      </td>
                      <td className="break-all">{connection.issuer}</td>
                      <td><Badge tone={connection.secretConfigured ? 'green' : 'amber'}>{connection.secretConfigured ? 'Configured' : 'Missing'}</Badge></td>
                      <td><Badge tone={toneForStatus(connection.status)}>{connection.status}</Badge></td>
                      <td>
                        {canManage ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              className="rounded border border-slate-300 px-2 py-1 text-xs"
                              value=""
                              onChange={(event) => {
                                const nextStatus = event.target.value;
                                if (nextStatus) updateConnection.mutate({ id: connection.id, nextStatus });
                              }}
                            >
                              <option value="">Set status…</option>
                              {SSO_CONNECTION_STATUSES.filter((item) => item !== connection.status).map((item) => (
                                <option key={item} value={item}>{item}</option>
                              ))}
                            </select>
                            {connection.status === 'DISABLED' ? null : (
                              <button className="text-rose-600 hover:underline" onClick={() => {
                                if (window.confirm(`Disable ${connection.displayName}?`)) disableConnection.mutate(connection.id);
                              }}>Disable</button>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={connectionPage} pageSize={20} total={connections.data.total} onPage={setConnectionPage} />
          </>
        ) : null}
      </Card>

      <Card title="Identity links" className="mt-6">
        {canManage && showLinkForm ? (
          <form onSubmit={submitLink} className="mb-6 grid gap-4 sm:grid-cols-3">
            <QueryNotice isLoading={allConnections.isLoading} error={allConnections.error} />
            <Field label="User ID"><input className={inputClass} value={linkUserId} onChange={(event) => setLinkUserId(event.target.value)} placeholder="UUID" required /></Field>
            <Field label="Connection">
              <select className={inputClass} value={linkConnectionId} onChange={(event) => setLinkConnectionId(event.target.value)} required>
                <option value="">Select connection</option>
                {allConnections.data?.items.map((connection) => (
                  <option key={connection.id} value={connection.id}>{connection.displayName}</option>
                ))}
              </select>
            </Field>
            <Field label="External subject"><input className={inputClass} value={externalSubject} onChange={(event) => setExternalSubject(event.target.value)} required /></Field>
            <div className="sm:col-span-3"><Button type="submit" disabled={createLink.isPending}>Create link</Button></div>
          </form>
        ) : null}

        <QueryNotice isLoading={links.isLoading} error={links.error} empty={links.data?.items.length === 0} />
        {links.data && links.data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>User</th><th>Connection</th><th>External subject</th><th>Status</th><th>Linked</th><th>Actions</th></tr></thead>
                <tbody>
                  {links.data.items.map((link) => (
                    <tr key={link.id}>
                      <td className="break-all">{link.userId}</td>
                      <td>{allConnections.data?.items.find((connection) => connection.id === link.connectionId)?.displayName ?? link.connectionId}</td>
                      <td>{link.externalSubject}</td>
                      <td><Badge tone={link.status === 'ACTIVE' ? 'green' : 'red'}>{link.status}</Badge></td>
                      <td>{formatDateTime(link.linkedAt)}</td>
                      <td>
                        {canManage && link.status === 'ACTIVE' ? (
                          <button className="text-rose-600 hover:underline" onClick={() => {
                            if (window.confirm('Revoke this identity link?')) revokeLink.mutate(link.id);
                          }}>Revoke</button>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={linkPage} pageSize={20} total={links.data.total} onPage={setLinkPage} />
          </>
        ) : null}
      </Card>

      <Card title="Deprovisioning rules" className="mt-6">
        {canManage ? (
          <form onSubmit={submitRule} className="mb-6 grid gap-4 sm:grid-cols-3">
            <Field label="Name"><input className={inputClass} value={ruleName} onChange={(event) => setRuleName(event.target.value)} required /></Field>
            <Field label="Trigger">
              <select className={inputClass} value={trigger} onChange={(event) => setTrigger(event.target.value)}>
                {DEPROVISIONING_TRIGGERS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="Note (optional)"><input className={inputClass} value={ruleNote} onChange={(event) => setRuleNote(event.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={revokeSessions} onChange={(event) => setRevokeSessions(event.target.checked)} /> Revoke sessions</label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={revokeSsoLinks} onChange={(event) => setRevokeSsoLinks(event.target.checked)} /> Revoke SSO links</label>
            <div><Button type="submit" disabled={createRule.isPending}>Save rule</Button></div>
          </form>
        ) : null}

        <QueryNotice isLoading={rules.isLoading} error={rules.error} empty={rules.data?.length === 0} />
        {rules.data && rules.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Name</th><th>Trigger</th><th>Sessions</th><th>Links</th><th>Note</th><th>Updated</th></tr></thead>
              <tbody>
                {rules.data.map((rule) => (
                  <tr key={rule.id}>
                    <td className="font-medium">{rule.name}</td>
                    <td><Badge tone="blue">{rule.trigger}</Badge></td>
                    <td>{rule.revokeSessions ? 'Yes' : 'No'}</td>
                    <td>{rule.revokeSsoLinks ? 'Yes' : 'No'}</td>
                    <td>{rule.note ?? '—'}</td>
                    <td>{formatDateTime(rule.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <Card title="Deprovision user" className="mt-6">
        {canDeprovision ? (
          <form onSubmit={submitDeprovision} className="grid gap-4 sm:grid-cols-3">
            <Field label="User ID"><input className={inputClass} value={deprovisionUserId} onChange={(event) => setDeprovisionUserId(event.target.value)} placeholder="UUID" required /></Field>
            <Field label="Reason"><input className={inputClass} value={deprovisionReason} onChange={(event) => setDeprovisionReason(event.target.value)} required /></Field>
            <div className="flex items-end"><Button type="submit" variant="danger" disabled={deprovision.isPending}>Deprovision</Button></div>
          </form>
        ) : (
          <ErrorBlock message="Deprovisioning requires sso.manage and user.manage permissions." />
        )}
      </Card>
    </>
  );
}
