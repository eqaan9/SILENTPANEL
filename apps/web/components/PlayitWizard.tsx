'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, CopyButton, Diagnostics, ErrorNote, Field, Notice } from './ui';

const AGENT_TONE: Record<string, 'success' | 'warning' | 'danger' | 'default'> = {
  online: 'success',
  connecting: 'warning',
  configuration_error: 'danger',
  offline: 'danger',
  not_configured: 'default',
  claim_required: 'warning',
};

export default function PlayitWizard({
  serverId,
  network,
  isAdmin,
  onClose,
  onChanged,
}: {
  serverId: string;
  network: any;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const supportedEditions = network?.supportedEditions ?? [];
  const javaEdition = supportedEditions.find((e: any) => e.id === 'java');
  const bedrockEdition = supportedEditions.find((e: any) => e.id === 'bedrock');
  const [step, setStep] = useState(1);
  const [localPort, setLocalPort] = useState<number>(Number(network?.localPort ?? network?.allocations?.[0]?.port ?? 25565));
  const [edition, setEdition] = useState('java');
  const [hostname, setHostname] = useState('');
  const [port, setPort] = useState('');
  const [name, setName] = useState(network?.serverName ? `${network.serverName} Java tunnel` : 'Minecraft Java');
  const [secretKey, setSecretKey] = useState('');
  const [checkResult, setCheckResult] = useState<any>(null);
  const [assocResult, setAssocResult] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmedTunnel, setConfirmedTunnel] = useState(false);

  const agent = checkResult?.agent ?? network?.agent ?? null;
  const node = network?.node ?? null;
  const serverOnline = checkResult?.serverState ? checkResult.serverState === 'running' : network?.serverState === 'running';
  const agentReady = agent?.status === 'online' || agent?.status === 'connecting';
  const protocol = edition === 'java' ? 'tcp' : 'nethernet';
  const localReachable = checkResult?.live?.localReachable ?? null;
  const minecraft = checkResult?.live?.minecraft ?? null;

  async function runCheck(withEndpoint = false) {
    setBusy('check'); setErr('');
    try {
      const res = await api<any>(`/servers/${serverId}/tunnels/check`, {
        method: 'POST',
        body: JSON.stringify({
          localPort: Number(localPort),
          edition,
          protocol,
          ...(withEndpoint && hostname && port ? { hostname: hostname.trim(), port: Number(port) } : {}),
        }),
      });
      setCheckResult(res);
      return res;
    } catch (e: any) {
      setErr(e.message || 'Check failed');
      return null;
    } finally {
      setBusy('');
    }
  }

  async function installAgent() {
    if (!node?.id) return;
    setBusy('install'); setErr('');
    try {
      await api(`/admin/nodes/${node.id}/playit/install`, {
        method: 'POST',
        body: JSON.stringify({ secretKey }),
      });
      setSecretKey('');
      await runCheck(false);
      await onChanged();
    } catch (e: any) {
      setErr(e.message || 'Could not install the Playit agent');
    } finally {
      setBusy('');
    }
  }

  async function stepOneNext() {
    const res = await runCheck(false);
    if (res) setStep(2);
  }

  async function testEndpoint() {
    if (!hostname.trim() || !port) {
      setErr('Enter the public hostname and port from your Playit tunnel first.');
      return;
    }
    await runCheck(true);
  }

  async function retestSavedTunnel() {
    if (!assocResult?.tunnel?.id) { await testEndpoint(); return; }
    setBusy('check'); setErr('');
    try {
      const res = await api<any>(`/tunnels/${assocResult.tunnel.id}/check`, { method: 'POST' });
      setAssocResult((prev: any) => ({ ...prev, tunnel: res.tunnel, agent: res.agent, live: res.live, diagnostics: res.diagnostics }));
      setCheckResult((prev: any) => ({ ...prev, agent: res.agent, live: res.live, diagnostics: res.diagnostics, serverState: prev?.serverState ?? network?.serverState }));
      await onChanged();
    } catch (e: any) {
      setErr(e.message || 'Test failed');
    } finally {
      setBusy('');
    }
  }

  async function saveAssociation() {
    if (!hostname.trim() || !port) {
      setErr('Enter the public hostname and port from your Playit tunnel first.');
      return;
    }
    setBusy('save'); setErr('');
    try {
      const res = await api<any>(`/servers/${serverId}/tunnels`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || undefined,
          localPort: Number(localPort),
          edition,
          protocol,
          hostname: hostname.trim(),
          port: Number(port),
        }),
      });
      setAssocResult(res);
      setCheckResult(res);
      setStep(4);
      await onChanged();
    } catch (e: any) {
      setErr(e.message || 'Could not save the tunnel association');
    } finally {
      setBusy('');
    }
  }

  const steps = ['Local port', 'Node & agent', 'Playit tunnel', 'Public endpoint'];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="sp-card max-w-3xl w-full mx-auto my-2 overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border/60 sp-surface-glow">
          <div>
            <div className="flex items-center gap-2">
              <div className="sp-icon-tile">⇌</div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">Set up Playit.gg</h2>
                <p className="text-xs text-muted">Public address for {network?.serverName ?? 'this server'} without port forwarding.</p>
              </div>
            </div>
          </div>
          <button className="sp-btn sp-btn-ghost text-xs px-2.5 py-1.5" onClick={onClose}>Close</button>
        </div>

        <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2 overflow-x-auto">
          {steps.map((label, i) => {
            const n = i + 1;
            const active = step === n;
            const done = step > n;
            return (
              <button key={label} type="button" onClick={() => n <= step && setStep(n)} className="flex items-center gap-2 shrink-0">
                <span className={`w-7 h-7 rounded-full grid place-items-center text-[11px] font-extrabold border ${active ? 'bg-primary text-white border-primary shadow-[0_0_18px_-4px_var(--primary)]' : done ? 'bg-primary/25 text-white border-primary/40' : 'bg-surface2 text-muted border-border'}`}>{done ? '✓' : n}</span>
                <span className={`text-xs font-semibold ${active ? 'text-foreground' : 'text-muted'}`}>{label}</span>
                {i < steps.length - 1 && <span className="w-5 h-px bg-border mx-1" />}
              </button>
            );
          })}
        </div>

        <div className="p-5 space-y-4">
          <ErrorNote error={err} />

          {step === 1 && (
            <>
              <div className="sp-card-2 p-4 space-y-2">
                <div className="text-xs text-muted uppercase tracking-wider font-bold">Server</div>
                <div className="text-sm font-semibold">{network?.serverName} <span className="text-muted font-normal">· {network?.serverState}</span></div>
                <div className="text-xs text-muted">Node: {node?.name ?? '—'} ({node?.status ?? 'unknown'}) · Local bind {network?.localAddress ?? 'no allocation'}</div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Confirm the local Minecraft port" hint="The container publishes this port on the node host. The Playit agent forwards to 127.0.0.1 on this port.">
                  <select className="sp-input" value={localPort} onChange={(e) => setLocalPort(Number(e.target.value))}>
                    {(network?.allocations ?? []).map((a: any) => (
                      <option key={a.id} value={a.port}>{a.port}{a.primary ? ' (primary)' : ''} — {a.ip}</option>
                    ))}
                    {(network?.allocations ?? []).length === 0 && <option value={localPort}>{localPort}</option>}
                  </select>
                </Field>
                <Field label="Server edition and tunnel protocol">
                  <div className="space-y-2">
                    <button type="button" onClick={() => setEdition('java')} className={`w-full text-left px-3 py-2 rounded-xl border text-xs ${edition === 'java' ? 'border-primary bg-primary/15' : 'border-border'}`}>
                      <div className="font-bold">Minecraft Java · TCP</div>
                      <div className="text-muted mt-0.5">Playit tunnel type: Minecraft Java</div>
                    </button>
                    {bedrockEdition && (
                      <button type="button" disabled className="w-full text-left px-3 py-2 rounded-xl border border-border opacity-60 text-xs cursor-not-allowed">
                        <div className="font-bold">Minecraft Bedrock (NetherNet) · UDP</div>
                        <div className="text-muted mt-0.5">Not supported: needs WaterdogPE and an experimental Playit tunnel. A Java tunnel does not support Bedrock clients.</div>
                      </button>
                    )}
                  </div>
                </Field>
              </div>

              <Notice tone="primary">
                The Playit agent runs on node <b>{node?.name}</b> with host networking. The public tunnel address is separate from the server bind address; the server keeps its local allocation.
              </Notice>

              <div className="flex justify-end gap-2">
                <button className="sp-btn sp-btn-primary" disabled={busy === 'check' || localPortInvalid()} onClick={stepOneNext}>
                  {busy === 'check' ? 'Checking node…' : 'Check node and agent →'}
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sp-card-2 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Node</div>
                  <div className="mt-1 flex items-center gap-2 text-sm font-semibold">{node?.name} <Badge tone={agent?.nodeOnline ? 'success' : 'danger'}>{agent?.nodeOnline ? 'online' : 'offline'}</Badge></div>
                </div>
                <div className="sp-card-2 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Playit agent</div>
                  <div className="mt-1 flex items-center gap-2 text-sm font-semibold"><Badge tone={AGENT_TONE[agent?.status] ?? 'default'}>{agent?.statusLabel ?? 'Unknown'}</Badge></div>
                  {agent?.lastError && <div className="text-[11px] text-danger mt-1 break-words">{agent.lastError}</div>}
                </div>
                <div className="sp-card-2 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Provider reachability</div>
                  <div className="mt-1 text-sm font-semibold">{agent?.providerReachable === false ? 'Cannot reach playit.gg:443' : agent?.providerReachable === true ? 'playit.gg:443 reachable' : 'Not checked'}</div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sp-card-2 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Minecraft server</div>
                  <div className="mt-1 flex items-center gap-2 text-sm font-semibold">{checkResult?.serverState ?? network?.serverState} <Badge tone={serverOnline ? 'success' : 'danger'}>{serverOnline ? 'running' : 'not running'}</Badge></div>
                  <div className="text-[11px] text-muted mt-1">Local port {localPort}: {localReachable === null ? 'not checked' : localReachable ? 'reachable from node agent' : 'not listening'}</div>
                </div>
                <div className="sp-card-2 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Tunnel protocol</div>
                  <div className="mt-1 text-sm font-semibold">Minecraft Java · TCP</div>
                  <div className="text-[11px] text-muted mt-1">Origin on node host: 127.0.0.1:{localPort}</div>
                </div>
              </div>

              <Diagnostics items={checkResult?.diagnostics ?? network?.diagnostics} />

              {agent && ['not_configured', 'claim_required', 'configuration_error', 'offline'].includes(agent.status) && (
                <div className="sp-card-2 p-4 space-y-3 border-primary/30">
                  <div className="text-sm font-bold">Install or claim the Playit agent on the node</div>
                  <p className="text-xs text-muted leading-relaxed">
                    Playit's public API does not provision tunnels automatically. Sign in to Playit, generate a Docker agent secret key, then install it on node <b>{node?.name}</b>.
                    The agent runs on the node, not on the panel server. The secret is encrypted and never shown again.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a className="sp-btn sp-btn-ghost text-xs" href={agent?.setupUrl ?? network?.setupUrl} target="_blank" rel="noreferrer">Open Playit agent setup ↗</a>
                    <a className="sp-btn sp-btn-ghost text-xs" href={agent?.tunnelsUrl ?? network?.tunnelsUrl} target="_blank" rel="noreferrer">Open Playit tunnels ↗</a>
                  </div>
                  {isAdmin ? (
                    <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
                      <Field label="Playit agent secret key" hint="Paste the key from the Playit setup wizard. It is sent to the node agent over a signed request.">
                        <input className="sp-input font-mono text-xs" type="password" autoComplete="off" placeholder="Paste secret key" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} />
                      </Field>
                      <button className="sp-btn sp-btn-primary" disabled={!secretKey.trim() || busy === 'install'} onClick={installAgent}>{busy === 'install' ? 'Installing on node…' : 'Install agent on node'}</button>
                    </div>
                  ) : (
                    <Notice tone="warning">An administrator must install the Playit agent on node {node?.name}. Agent installation and node-level management are restricted to administrators. Ask an admin to open Admin → Infrastructure → Tunnels.</Notice>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2">
                <div className="flex gap-2">
                  <button className="sp-btn sp-btn-ghost" onClick={() => setStep(1)}>← Back</button>
                  <button className="sp-btn sp-btn-ghost" disabled={busy === 'check'} onClick={() => runCheck(false)}>{busy === 'check' ? 'Checking…' : 'Re-check'}</button>
                </div>
                <button className="sp-btn sp-btn-primary" disabled={!agentReady} onClick={() => setStep(3)}>Continue to Playit tunnel →</button>
              </div>
              {!agentReady && <div className="text-[11px] text-warning text-right">The Playit agent must be online or connecting before you create the tunnel.</div>}
            </>
          )}

          {step === 3 && (
            <>
              <Notice tone="primary">
                Playit's public API does not create tunnels automatically. Create the tunnel in the Playit dashboard for the agent on node <b>{node?.name}</b>.
              </Notice>
              <div className="sp-card-2 p-4 space-y-2 text-xs leading-relaxed">
                <div className="text-sm font-bold">Tunnel checklist</div>
                <ol className="list-decimal pl-5 space-y-1.5 text-muted">
                  <li>Open the Playit Tunnels page and sign in to the account that owns the agent secret key.</li>
                  <li>Click <b className="text-foreground">New tunnel</b> and name it (for example {name || 'Minecraft Java'}).</li>
                  <li>Choose tunnel type <b className="text-foreground">Minecraft Java</b>. Do not choose a Bedrock tunnel for a Java server.</li>
                  <li>Set the local/origin address to <b className="text-foreground">127.0.0.1</b> and port <b className="text-foreground">{localPort}</b> on node {node?.name}.</li>
                  <li>Create the tunnel and copy its public hostname and port.</li>
                </ol>
                <div className="pt-2 flex flex-wrap gap-2">
                  <a className="sp-btn sp-btn-primary text-xs" href={agent?.tunnelsUrl ?? network?.tunnelsUrl} target="_blank" rel="noreferrer">Open Playit Tunnels ↗</a>
                  <span className="text-[11px] text-muted self-center">Agent: {agent?.statusLabel ?? 'unknown'} · local target 127.0.0.1:{localPort}</span>
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" className="mt-0.5" checked={confirmedTunnel} onChange={(e) => setConfirmedTunnel(e.target.checked)} />
                <span>I created the tunnel in the Playit dashboard with type Minecraft Java (TCP) and origin 127.0.0.1:{localPort}.</span>
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Tunnel name (panel label)"><input className="sp-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <div />
                <Field label="Public hostname from Playit" hint="Example: survival.joinmc.link. Copy it from the Playit tunnel page.">
                  <input className="sp-input font-mono text-xs" placeholder="your-tunnel.joinmc.link" value={hostname} onChange={(e) => setHostname(e.target.value)} />
                </Field>
                <Field label="Public port from Playit" hint="Use the port shown next to the tunnel address (often 25565 or the assigned port).">
                  <input className="sp-input font-mono text-xs" type="number" min={1} max={65535} placeholder="25565" value={port} onChange={(e) => setPort(e.target.value)} />
                </Field>
              </div>

              {checkResult?.diagnostics && <Diagnostics items={checkResult.diagnostics} />}
              {minecraft?.supported && (
                <div className="sp-card-2 p-3 text-xs space-y-1">
                  <div className="font-bold">Public endpoint test</div>
                  {minecraft.reachable ? (
                    <div className="text-success">Minecraft answered through the public address · {minecraft.version || 'unknown version'} · {minecraft.latencyMs ?? '?'} ms {minecraft.motd ? `· ${minecraft.motd}` : ''}</div>
                  ) : (
                    <div className="text-warning">No Minecraft answer yet: {minecraft.error || 'connection failed'}</div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2">
                <button className="sp-btn sp-btn-ghost" onClick={() => setStep(2)}>← Back</button>
                <div className="flex flex-wrap gap-2">
                  <button className="sp-btn sp-btn-ghost" disabled={busy === 'check' || !hostname.trim() || !port} onClick={testEndpoint}>{busy === 'check' ? 'Testing…' : 'Test public address'}</button>
                  <button className="sp-btn sp-btn-primary" disabled={busy === 'save' || !confirmedTunnel || !hostname.trim() || !port} onClick={saveAssociation}>{busy === 'save' ? 'Verifying…' : 'Save & verify tunnel'}</button>
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              {assocResult?.tunnel ? (
                <div className="sp-card-2 p-5 text-center space-y-3">
                  <div className="text-xs uppercase tracking-wider text-muted font-bold">Address players should use</div>
                  <div className="text-xl sm:text-2xl font-extrabold font-mono break-all">{assocResult.tunnel.hostname}:{assocResult.tunnel.port}</div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <CopyButton text={`${assocResult.tunnel.hostname}:${assocResult.tunnel.port}`} label="Copy address" className="sp-btn-primary border-transparent text-white" />
                    <Badge tone={assocResult.tunnel.verified ? 'success' : assocResult.tunnel.status === 'error' ? 'danger' : 'warning'}>{assocResult.tunnel.statusLabel}</Badge>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2 text-left pt-2">
                    <div className="rounded-xl border border-border/70 p-3">
                      <div className="text-[10px] uppercase text-muted font-bold">Playit agent</div>
                      <div className="mt-1 text-xs font-semibold">{agent?.statusLabel ?? 'Unknown'}</div>
                    </div>
                    <div className="rounded-xl border border-border/70 p-3">
                      <div className="text-[10px] uppercase text-muted font-bold">Tunnel</div>
                      <div className="mt-1 text-xs font-semibold">{assocResult.tunnel.verified ? 'Online and verified' : assocResult.tunnel.tunnelOnline ? 'Agent connected, not verified' : 'Not online'}</div>
                    </div>
                    <div className="rounded-xl border border-border/70 p-3">
                      <div className="text-[10px] uppercase text-muted font-bold">Minecraft server</div>
                      <div className="mt-1 text-xs font-semibold">{checkResult?.serverState ?? network?.serverState}</div>
                    </div>
                  </div>
                  {assocResult.tunnel.verified ? (
                    <Notice tone="success">The node agent reached the Minecraft server through the public Playit address. Players can join with {assocResult.tunnel.hostname}:{assocResult.tunnel.port}.</Notice>
                  ) : (
                    <Notice tone="warning">
                      {assocResult.tunnel.lastError || 'The tunnel is not verified yet.'} The public address is saved, but do not treat it as working until the test passes.
                    </Notice>
                  )}
                  <Diagnostics items={assocResult.diagnostics} className="text-left" />
                </div>
              ) : (
                <Notice tone="warning">No tunnel result was returned.</Notice>
              )}

              <div className="flex flex-wrap justify-between gap-2">
                <button className="sp-btn sp-btn-ghost" onClick={() => { setStep(3); setAssocResult(null); }}>← Change address</button>
                <div className="flex gap-2">
                  <button className="sp-btn sp-btn-ghost" disabled={busy === 'check'} onClick={retestSavedTunnel}>{busy === 'check' ? 'Testing…' : 'Test again'}</button>
                  <button className="sp-btn sp-btn-primary" onClick={() => { onChanged(); onClose(); }}>Done</button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  function localPortInvalid() {
    return !Number.isInteger(Number(localPort)) || Number(localPort) < 1 || Number(localPort) > 65535;
  }
}
