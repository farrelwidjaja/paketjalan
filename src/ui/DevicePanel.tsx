import { useEffect, useState } from 'react'
import { useApp } from '../state/store.ts'
import { editTables } from '../state/tables.ts'
import { Sheet } from './Sheet.tsx'
import { DeviceIcon, IconPower, IconSend, IconLink, IconUnlink, IconTrash } from './icons.tsx'
import { DEVICE_COLOR, TYPE_LABEL } from '../lib/colors.ts'
import { WHAT_IS } from '../data/content.ts'
import { hostCfg, isEndHost, linksOf, other, portOf, routingTable, renewLease, stpBlocked, ifaceUp } from '../sim/engine.ts'
import { VLANS, INTERNET } from '../sim/topology.ts'
import { prefixToMask, isValidIp, isNetOrBroadcast, sameSubnet, inNet, isApipa } from '../sim/ip.ts'
import { deviceIssue } from '../lib/status.ts'
import { cmd } from '../lib/bus.ts'
import type { Device, Net } from '../sim/types.ts'
import { AclRules, ArpCache, BackupLinks, DesignNotes, NatRows, useTableView } from './Tables.tsx'

const SERVICE_INFO: Record<string, { name: string; port: string; text: string }> = {
  web: { name: 'Website (HTTP/HTTPS)', port: 'TCP 80 dan 443', text: 'Menyajikan halaman intranet.kantor.internal.' },
  file: { name: 'Berbagi file (SMB)', port: 'TCP 445', text: 'Tempat menyimpan dan mengambil dokumen bersama.' },
  dns: { name: 'DNS', port: 'UDP 53', text: 'Menerjemahkan nama menjadi alamat IP untuk staf.' },
  chat: { name: 'Chat kantor', port: 'TCP 5222', text: 'Meneruskan pesan antar-karyawan.' },
  print: { name: 'Cetak (IPP)', port: 'TCP 631', text: 'Menerima dokumen untuk dicetak.' },
  dhcp: { name: 'DHCP', port: 'UDP 67', text: 'Membagikan IP otomatis ke VLAN 10 dan VLAN 20.' },
}

const MASKS = [8, 16, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30]

function speedText(mbps: number) {
  return mbps >= 1000 ? `${mbps / 1000} Gbps` : `${mbps} Mbps`
}

const MEDIUM: Record<string, string> = { copper: 'Kabel tembaga', fiber: 'Fiber optik', wifi: 'Wi-Fi', wan: 'Jalur ISP' }

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className={`v${mono ? ' mono' : ''}`}>{v}</span>
    </div>
  )
}

function vlanChip(v?: number) {
  if (!v || !VLANS[v]) return null
  return (
    <span className="chip" style={{ borderColor: VLANS[v].color, color: VLANS[v].color }}>
      VLAN {v} · {VLANS[v].name}
    </span>
  )
}

export function DevicePanel() {
  const id = useApp((s) => s.selected)
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const d = id ? net.devices[id] : null
  if (!d) return null
  return <DeviceBody key={d.id} d={d} net={net} />
}

function DeviceBody({ d, net }: { d: Device; net: Net }) {
  const st = useApp.getState()
  const panel = useApp((s) => s.panel)
  const building = panel === 'build'
  const issue = deviceIssue(net, d)
  const cfg = isEndHost(d) && d.type !== 'internet' ? hostCfg(net, d) : null
  const vlan = cfg?.vlan ?? (d.type === 'server' || d.type === 'printer' ? d.vlan : undefined)
  const info = WHAT_IS[d.type]
  const close = () => {
    st.select(null)
    cmd({ type: 'stopFollow' })
  }

  const toggleOnline = () => {
    st.mutate((n) => {
      n.devices[d.id].online = !n.devices[d.id].online
    }, { base: building })
    st.toast(`${d.name} ${d.online ? 'dimatikan' : 'dinyalakan'}.`, d.online ? 'warn' : 'ok')
  }

  return (
    <Sheet
      side="right"
      label={`Detail ${d.name}`}
      title={d.name}
      icon={<DeviceIcon type={d.type} size={22} />}
      accent={DEVICE_COLOR[d.type]}
      sub={
        <>
          <span>{TYPE_LABEL[d.type]}</span>
          <span className={`dot ${d.online ? 'on' : 'off'}`} aria-hidden />
          <span>{d.online ? 'Menyala' : 'Mati'}</span>
          {vlanChip(vlan)}
        </>
      }
      onClose={close}
    >
      {issue && (
        <div className="alert warn" role="status">
          <strong>{issue}.</strong> {issueText(issue)}
        </div>
      )}

      <details className="whatis">
        <summary>Ini apa?</summary>
        <p>{info.what}</p>
        <p className="analogy">{info.analogy}</p>
      </details>

      <div className="actions">
        {d.type !== 'switch' && d.type !== 'ap' && (
          <>
            <button
              className="btn primary"
              onClick={() => {
                st.setForm({ src: d.id, dst: d.id === 'srv' ? 'pc1' : d.id === 'internet' ? 'pc1' : st.form.dst === d.id ? 'srv' : st.form.dst })
                if (d.id === 'internet') st.setForm({ src: 'pc1', dst: 'internet' })
                st.set({ panel: 'send' })
                if (st.isMobile) st.select(null)
              }}
            >
              <IconSend size={16} /> {d.id === 'internet' ? 'Kirim paket ke sini' : 'Kirim paket dari sini'}
            </button>
            {d.id !== 'internet' && (
              <button
                className="btn"
                onClick={() => {
                  st.setForm({ dst: d.id, src: st.form.src === d.id ? (d.id === 'pc1' ? 'pc2' : 'pc1') : st.form.src })
                  st.set({ panel: 'send' })
                  if (st.isMobile) st.select(null)
                }}
              >
                Kirim ke sini
              </button>
            )}
          </>
        )}
        {d.type !== 'internet' && (
          <button className={`btn ${d.online ? 'danger' : 'ok'}`} onClick={toggleOnline}>
            <IconPower size={16} /> {d.online ? 'Matikan' : 'Nyalakan'}
          </button>
        )}
      </div>

      {building && <BuildEdit d={d} />}

      <section>
        <h3>Data teknis</h3>
        {cfg && (
          <>
            <Row k="Cara dapat IP" v={cfg.mode === 'dhcp' ? 'Otomatis (DHCP)' : 'Manual (statis)'} />
            <Row k="IP address" v={cfg.ip ?? 'Belum ada'} mono />
            <Row k="Subnet mask" v={`${prefixToMask(cfg.prefix)} (/${cfg.prefix})`} mono />
            <Row k="Gateway" v={cfg.gateway ?? 'Tidak ada'} mono />
            <Row k="DNS" v={cfg.dns ?? 'Tidak ada'} mono />
            {d.ssid && <Row k="Wi-Fi (SSID)" v={d.ssid} />}
            <Row k="VLAN" v={vlan ? `${vlan} (${VLANS[vlan]?.name ?? '-'})` : '-'} />
          </>
        )}
        {d.type === 'router' && (
          <div className="table-wrap">
            <table>
              <caption>Antarmuka</caption>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>IP</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {d.ifaces?.map((f) => (
                  <tr key={f.id}>
                    <td>{f.name}{f.vlan ? <div className="muted small">VLAN {f.vlan}</div> : null}</td>
                    <td className="mono">{f.ip}/{f.prefix}</td>
                    <td>{ifaceUp(net, d, f) ? <span className="ok-t">Aktif</span> : <span className="bad-t">Mati</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(d.type === 'switch' || d.type === 'ap') && d.ip && <Row k="IP manajemen" v={d.ip} mono />}
        {d.type === 'internet' && (
          <>
            <Row k="Website contoh" v={`${INTERNET.webName} (${INTERNET.web})`} mono />
            <Row k="DNS publik" v={INTERNET.dns} mono />
            <Row k="Gateway ISP" v={INTERNET.ispGw} mono />
          </>
        )}
        {d.type !== 'internet' && <Row k="MAC address" v={d.mac} mono />}
      </section>

      {cfg && <IpEditor d={d} key={`${d.id}-${cfg.mode}-${cfg.ip}`} />}

      {d.type === 'ap' && <SsidTable d={d} />}
      {d.type === 'router' && <RouterTables d={d} net={net} />}
      <AclRules d={d} />
      {(d.type === 'switch' || d.type === 'ap') && <MacTable d={d} net={net} />}
      {d.type !== 'switch' && d.type !== 'internet' && <ArpCache d={d} net={net} />}
      <BackupLinks d={d} />
      <DesignNotes d={d} />
      {(d.services?.length ?? 0) > 0 && d.type !== 'internet' && (
        <section>
          <h3>Layanan</h3>
          <ul className="svc">
            {d.services!.map((s) => {
              const off = (s === 'dns' && !net.services.dns) || (s === 'dhcp' && !net.services.dhcp)
              return (
                <li key={s}>
                  <strong>{SERVICE_INFO[s]?.name ?? s}</strong>
                  <span className="mono muted">{SERVICE_INFO[s]?.port}</span>
                  <span className={off ? 'bad-t' : 'ok-t'}>{off ? 'Mati' : 'Jalan'}</span>
                  <span className="muted small">{SERVICE_INFO[s]?.text}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <Ports d={d} net={net} building={building} />

      <section className="fact">
        <h3>Fakta menarik</h3>
        <p>{info.fact}</p>
      </section>
    </Sheet>
  )
}

function issueText(issue: string) {
  switch (issue) {
    case 'Mati':
      return 'Perangkat ini tidak menyala, jadi tidak bisa meneruskan atau menerima paket.'
    case 'Tidak dapat IP':
      return 'DHCP tidak menjawab, jadi perangkat memberi dirinya alamat 169.254.x.x yang tidak bisa keluar jaringan.'
    case 'IP salah subnet':
      return 'IP-nya tidak cocok dengan jaringan VLAN-nya, seperti rumah yang alamatnya di luar pagar kompleks.'
    case 'DHCP mati':
      return 'Perangkat baru tidak akan mendapat IP otomatis.'
    case 'DNS mati':
      return 'Nama seperti www.example.com tidak bisa diterjemahkan menjadi IP.'
    case 'Badai broadcast':
      return 'STP mati dan ada putaran kabel, jadi frame broadcast berputar tanpa henti.'
    case 'Kabel putus':
      return 'Satu-satunya sambungan perangkat ini putus.'
    default:
      return ''
  }
}

function Ports({ d, net, building }: { d: Device; net: Net; building: boolean }) {
  const st = useApp.getState()
  const links = linksOf(net, d.id)
  const blocked = stpBlocked(net)
  if (!links.length) return (
    <section>
      <h3>Port dan sambungan</h3>
      <p className="muted">Belum ada sambungan.</p>
    </section>
  )
  return (
    <section>
      <h3>Port dan sambungan</h3>
      <ul className="ports">
        {links.map((l) => {
          const o = net.devices[other(l, d.id)]
          const state = !l.up ? 'Putus' : blocked.has(l.id) ? 'Diblokir STP' : !o?.online ? 'Ujung lain mati' : 'Tersambung'
          return (
            <li key={l.id} onPointerEnter={() => st.setFocus({ link: l.id })} onPointerLeave={() => st.setFocus(null)}>
              <div className="port-main">
                <span className="mono port">{portOf(l, d.id)}</span>
                <span>
                  ke <strong>{o?.name ?? '?'}</strong>
                </span>
              </div>
              <div className="port-sub muted small">
                {MEDIUM[l.medium]} · {speedText(l.speed)}
                {l.trunk ? ' · trunk' : ''}
                {l.role ? ` · jalur ${l.role}` : ''}
                {l.ospfCost ? ` · cost OSPF ${l.ospfCost}` : ''}
              </div>
              <div className="port-act">
                <span className={state === 'Tersambung' ? 'ok-t' : state === 'Diblokir STP' ? 'warn-t' : 'bad-t'}>{state}</span>
                <button
                  className="btn small"
                  onClick={() => {
                    st.mutate((n) => {
                      n.links[l.id].up = !n.links[l.id].up
                    }, { base: building })
                    st.toast(`Link ${d.name} ↔ ${o?.name} ${l.up ? 'diputus' : 'disambung lagi'}.`, l.up ? 'warn' : 'ok')
                  }}
                  aria-label={`${l.up ? 'Putus' : 'Sambung'} link ${portOf(l, d.id)} ${d.name} ke ${o?.name ?? ''}`}
                >
                  {l.up ? <IconUnlink size={15} /> : <IconLink size={15} />} {l.up ? 'Putus' : 'Sambung'}
                </button>
                {building && (
                  <button
                    className="btn small ghost"
                    aria-label={`Hapus kabel ${d.name} ke ${o?.name ?? ''}`}
                    title="Hapus kabel"
                    onClick={() => {
                      st.mutate((n) => {
                        delete n.links[l.id]
                      }, { base: true })
                    }}
                  >
                    <IconTrash size={15} />
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function RouterTables({ d, net }: { d: Device; net: Net }) {
  const rt = routingTable(net, d.id)
  const st = useApp.getState()
  const ospfLinks = linksOf(net, d.id).filter((l) => net.devices[other(l, d.id)]?.type === 'router')
  return (
    <>
      <section>
        <h3>Tabel routing</h3>
        {!d.online ? (
          <p className="muted">Router mati, tabel routing kosong.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Jaringan tujuan</th>
                  <th>Lewat</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {rt.map((r, i) => (
                  <tr key={i} onPointerEnter={() => st.setFocus({ link: r.link })} onPointerLeave={() => st.setFocus(null)}>
                    <td className="mono">{r.type}</td>
                    <td className="mono">
                      {r.net}/{r.prefix}
                    </td>
                    <td className="mono">
                      {r.via ?? 'langsung'}
                      <div className="muted small">{r.iface.name}</div>
                    </td>
                    <td className="mono">
                      {r.type === 'S' ? '-' : r.cost}
                      {r.type === 'O' && <div className="muted small">{`${r.pathCost} + ${r.destCost}`}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">
          C = jaringan yang tersambung langsung. O = rute hasil OSPF; cost-nya dijumlah dari cost link menuju router lain ditambah cost port router itu ke jaringan tujuan (contoh: 10 + 10 = 20). O*E2 = rute default yang dibagikan lewat OSPF. S = rute statis buatan admin (tanpa cost OSPF). 0.0.0.0/0 artinya "semua tujuan lain".
        </p>
      </section>
      {ospfLinks.length > 0 && (
        <section>
          <h3>Tetangga OSPF</h3>
          <ul className="plain">
            {ospfLinks.map((l) => {
              const o = net.devices[other(l, d.id)]
              const up = l.up && o.online && d.online
              return (
                <li key={l.id}>
                  {`${o.name} lewat ${portOf(l, d.id)} (cost ${l.ospfCost ?? '-'}, link ${l.role ?? '-'}): `}
                  <span className={up ? 'ok-t' : 'bad-t'}>{up ? 'terhubung' : 'terputus'}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {d.id === 'r1' && (
        <section>
          <h3>Tabel NAT</h3>
          {!net.services.nat && <p className="bad-t">NAT dimatikan.</p>}
          <NatRows />
          <p className="muted small">PAT: banyak perangkat berbagi satu IP publik dengan cara membedakan nomor port. Balasan dari Internet dicocokkan dengan baris di tabel ini.</p>
        </section>
      )}
    </>
  )
}

function MacTable({ d, net }: { d: Device; net: Net }) {
  const view = useTableView()
  const t = view.rt.mac[d.id] ?? {}
  const rows = Object.entries(t)
  const byMac: Record<string, string> = {}
  for (const x of Object.values(net.devices)) {
    byMac[x.mac.toLowerCase()] = x.name
    for (const f of x.ifaces ?? []) byMac[f.mac.toLowerCase()] = x.name
  }
  return (
    <section>
      <h3>Tabel MAC</h3>
      {rows.length === 0 ? (
        <p className="muted">Masih kosong. Kirim paket yang lewat perangkat ini, lalu lihat ia mencatat MAC pengirim dan port asalnya.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>MAC address</th>
                <th>Port</th>
                <th>Milik</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([mac, v]) => (
                <tr key={mac}>
                  <td className="mono">{mac}</td>
                  <td className="mono">{v.port}</td>
                  <td>{byMac[mac.toLowerCase()] ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button
        className="btn small ghost"
        onClick={() => {
          editTables((rt) => {
            rt.mac[d.id] = {}
          })
          useApp.getState().bump()
        }}
      >
        Kosongkan tabel MAC
      </button>
    </section>
  )
}

function SsidTable({ d }: { d: Device }) {
  const st = useApp.getState()
  const building = st.panel === 'build'
  return (
    <section>
      <h3>Nama Wi-Fi (SSID) dan VLAN</h3>
      <p className="muted small">Setiap SSID dimasukkan ke satu VLAN. Ubah VLAN-nya, lalu HP yang tersambung akan meminta IP baru.</p>
      {Object.entries(d.ssids ?? {}).map(([ssid, v]) => (
        <label key={ssid} className="field inline">
          <span>
            Wi-Fi <strong>{ssid}</strong>
          </span>
          <select
            value={v}
            onChange={(e) => {
              const nv = Number(e.target.value)
              st.mutate((n) => {
                n.devices[d.id].ssids![ssid] = nv
                for (const x of Object.values(n.devices)) if (x.ssid === ssid && x.ipMode === 'dhcp') renewLease(n, x.id)
              }, { base: building })
              st.toast(`Wi-Fi ${ssid} sekarang masuk VLAN ${nv} (${VLANS[nv].name}).`, 'info')
            }}
            aria-label={`VLAN untuk Wi-Fi ${ssid}`}
          >
            {Object.entries(VLANS)
              .filter(([k]) => k !== '30')
              .map(([k, x]) => (
                <option key={k} value={k}>
                  VLAN {k} · {x.name}
                </option>
              ))}
          </select>
        </label>
      ))}
    </section>
  )
}

function IpEditor({ d }: { d: Device }) {
  const st = useApp.getState()
  const net = useApp((s) => s.net)
  const building = useApp((s) => s.panel === 'build')
  const cfg = hostCfg(net, d)
  const [mode, setMode] = useState<'dhcp' | 'static'>(cfg.mode)
  const [ip, setIp] = useState(d.ip ?? cfg.ip ?? '')
  const [prefix, setPrefix] = useState(d.prefix ?? cfg.prefix ?? 24)
  const [gw, setGw] = useState(d.gateway ?? cfg.gateway ?? '')
  const [dns, setDns] = useState(d.dns ?? cfg.dns ?? '')
  const [msg, setMsg] = useState<{ t: 'ok' | 'bad' | 'warn'; s: string } | null>(null)
  const canDhcp = d.type !== 'server'
  useEffect(() => setMsg(null), [mode])

  const errors: Record<string, string> = {}
  if (mode === 'static') {
    if (!isValidIp(ip)) errors.ip = 'Tulis IP dengan empat angka 0 sampai 255, dipisah titik. Contoh: 192.168.10.50'
    else if (isNetOrBroadcast(ip, prefix)) errors.ip = 'Alamat ini adalah alamat jaringan atau broadcast, jadi tidak boleh dipakai perangkat.'
    else {
      const dup = Object.values(net.devices).find((x) => x.id !== d.id && isEndHost(x) && x.type !== 'internet' && hostCfg(net, x).ip === ip)
      const rdup = Object.values(net.devices).find((x) => x.ifaces?.some((f) => f.ip === ip) || (x.id !== d.id && x.ip === ip && !isEndHost(x)))
      if (dup || rdup) errors.ip = `IP ini sudah dipakai ${(dup ?? rdup)!.name}. Setiap perangkat butuh IP yang unik.`
    }
    if (gw && !isValidIp(gw)) errors.gw = 'Gateway harus berupa IP yang valid.'
    else if (gw && isValidIp(ip) && !sameSubnet(ip, gw, prefix)) errors.gw = 'Gateway harus berada di jaringan yang sama dengan IP perangkat.'
    else if (gw && gw === ip) errors.gw = 'Gateway tidak boleh sama dengan IP perangkat sendiri.'
    if (dns && !isValidIp(dns)) errors.dns = 'DNS harus berupa IP yang valid.'
  }
  const ok = Object.keys(errors).length === 0
  const v = cfg.vlan !== undefined ? VLANS[cfg.vlan] : undefined
  const outOfVlan = mode === 'static' && ok && v && isValidIp(ip) && !inNet(ip, v.net, v.prefix)

  const apply = () => {
    if (!ok) return
    st.mutate((n) => {
      const x = n.devices[d.id]
      if (mode === 'dhcp') {
        x.ipMode = 'dhcp'
        renewLease(n, d.id)
      } else {
        x.ipMode = 'static'
        x.ip = ip
        x.prefix = prefix
        x.gateway = gw || undefined
        x.dns = dns || undefined
      }
    }, { base: building })
    const after = hostCfg(useApp.getState().net, useApp.getState().net.devices[d.id])
    if (mode === 'dhcp') {
      if (after.apipa) setMsg({ t: 'bad', s: `DHCP tidak menjawab. ${d.name} memakai alamat sementara ${after.ip}.` })
      else setMsg({ t: 'ok', s: `${d.name} mendapat IP ${after.ip} dari DHCP.` })
    } else if (outOfVlan) {
      setMsg({ t: 'warn', s: `Tersimpan, tetapi ${ip} tidak cocok dengan VLAN ${cfg.vlan} (${v!.net}/${v!.prefix}). Paket tidak akan bisa keluar.` })
    } else setMsg({ t: 'ok', s: `IP manual ${ip}/${prefix} tersimpan.` })
  }

  return (
    <section>
      <h3>Atur IP</h3>
      <div className="seg" role="radiogroup" aria-label="Cara mendapat IP">
        {canDhcp && (
          <button role="radio" aria-checked={mode === 'dhcp'} className={mode === 'dhcp' ? 'on' : ''} onClick={() => setMode('dhcp')}>
            Otomatis (DHCP)
          </button>
        )}
        <button role="radio" aria-checked={mode === 'static'} className={mode === 'static' ? 'on' : ''} onClick={() => setMode('static')}>
          Manual
        </button>
      </div>
      {mode === 'static' && (
        <div className="form">
          <label className="field">
            <span>IP address</span>
            <input inputMode="decimal" value={ip} onChange={(e) => setIp(e.target.value.trim())} aria-invalid={!!errors.ip} aria-describedby={errors.ip ? 'ip-err' : undefined} placeholder="192.168.10.50" />
            {errors.ip && (
              <em
                className="err"
                id="ip-err"
                role="alert"
                ref={(el) => el?.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
              >
                {errors.ip}
              </em>
            )}
          </label>
          <label className="field">
            <span>Subnet mask</span>
            <select value={prefix} onChange={(e) => setPrefix(Number(e.target.value))}>
              {MASKS.map((p) => (
                <option key={p} value={p}>
                  {prefixToMask(p)} (/{p})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Gateway</span>
            <input inputMode="decimal" value={gw} onChange={(e) => setGw(e.target.value.trim())} aria-invalid={!!errors.gw} placeholder="192.168.10.1" />
            {errors.gw && <em className="err">{errors.gw}</em>}
          </label>
          <label className="field">
            <span>DNS</span>
            <input inputMode="decimal" value={dns} onChange={(e) => setDns(e.target.value.trim())} aria-invalid={!!errors.dns} placeholder="192.168.30.10" />
            {errors.dns && <em className="err">{errors.dns}</em>}
          </label>
          {v && (
            <p className="muted small">
              Petunjuk: VLAN {cfg.vlan} ({v.name}) memakai jaringan {v.net}/{v.prefix} dengan gateway {v.gw}.
            </p>
          )}
          {isValidIp(ip) && isApipa(ip) && <p className="warn-t small">Alamat 169.254.x.x hanya untuk keadaan darurat saat DHCP tidak menjawab.</p>}
        </div>
      )}
      <div className="actions">
        <button className="btn primary" onClick={apply} disabled={!ok}>
          {mode === 'dhcp' ? 'Minta IP baru (DHCP)' : 'Simpan IP manual'}
        </button>
      </div>
      {msg && (
        <p className={`alert ${msg.t}`} role="status">
          {msg.s}
        </p>
      )}
    </section>
  )
}

function BuildEdit({ d }: { d: Device }) {
  const st = useApp.getState()
  const [name, setName] = useState(d.name)
  const protectedDev = d.type === 'internet' || d.type === 'router'
  const nameErr = !name.trim() ? 'Nama tidak boleh kosong.' : name.length > 28 ? 'Nama maksimal 28 huruf.' : null
  const wired = isEndHost(d) && d.type !== 'phone' && d.type !== 'internet'
  return (
    <section className="build-edit">
      <h3>Ubah di mode bangun</h3>
      <label className="field">
        <span>Nama perangkat</span>
        <input value={name} maxLength={28} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameErr} />
        {nameErr && <em className="err">{nameErr}</em>}
      </label>
      <div className="actions">
        <button
          className="btn"
          disabled={!!nameErr || name === d.name}
          onClick={() => {
            st.mutate((n) => {
              n.devices[d.id].name = name.trim()
            }, { base: true })
            st.toast('Nama perangkat diperbarui.', 'ok')
          }}
        >
          Simpan nama
        </button>
      </div>
      {wired && (
        <label className="field inline">
          <span>VLAN</span>
          <select
            value={d.vlan ?? 10}
            onChange={(e) => {
              const nv = Number(e.target.value)
              st.mutate((n) => {
                n.devices[d.id].vlan = nv
                if (n.devices[d.id].ipMode === 'dhcp') renewLease(n, d.id)
              }, { base: true })
            }}
          >
            {Object.entries(VLANS).map(([k, x]) => (
              <option key={k} value={k}>
                VLAN {k} · {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!protectedDev ? (
        <button
          className="btn danger"
          onClick={() => {
            st.mutate((n) => {
              for (const l of Object.values(n.links)) if (l.a === d.id || l.b === d.id) delete n.links[l.id]
              delete n.devices[d.id]
              delete n.leases[d.id]
            }, { base: true })
            st.select(null)
            st.toast(`${d.name} dihapus dari topologi.`, 'warn')
          }}
        >
          <IconTrash size={16} /> Hapus perangkat
        </button>
      ) : (
        <p className="muted small">Router dan Internet tidak bisa dihapus di mode bangun agar jalur ke Internet tetap ada.</p>
      )}
    </section>
  )
}
