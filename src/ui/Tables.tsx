import { useState } from 'react'
import { useApp } from '../state/store.ts'
import { editTables } from '../state/tables.ts'
import { viewTables, viewTrip } from '../anim/player.ts'
import { routingTable, isRouter, isBridge, clearRuntime, type NatEntry } from '../sim/engine.ts'
import { isDocIp } from '../sim/ip.ts'
import type { Device, Net } from '../sim/types.ts'

/** Berlangganan perubahan langkah dan tabel supaya isi tabel selalu sesuai posisi langkah. */
export function useTableView() {
  useApp((s) => s.rev)
  useApp((s) => s.log.shown)
  useApp((s) => s.log.seg)
  return viewTables()
}

/** Nama pemilik untuk sebuah MAC (perangkat atau antarmuka router). */
function macOwners(net: Net) {
  const by: Record<string, string> = {}
  for (const x of Object.values(net.devices)) {
    by[x.mac.toLowerCase()] = x.name
    for (const f of x.ifaces ?? []) by[f.mac.toLowerCase()] = `${x.name} ${f.name}`
  }
  by['02:49:53:50:00:01'] = 'Router penyedia internet'
  return by
}

export function ArpCache({ d, net }: { d: Device; net: Net }) {
  const view = useTableView()
  const rows = Object.entries(view.rt.arp[d.id] ?? {})
  const owners = macOwners(net)
  return (
    <section>
      <h3>Cache ARP</h3>
      {rows.length === 0 ? (
        <p className="muted">Masih kosong. Kirim paket dari atau ke {d.name}; saat ia perlu MAC tetangganya, ia bertanya lewat ARP lalu menyimpan jawabannya di sini.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>IP</th>
                <th>MAC</th>
                <th>Milik</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([ip, v]) => {
                const fresh = view.freshArp.has(`${d.id}|${ip}`)
                return (
                  <tr key={ip} className={fresh ? 'flash-new' : undefined}>
                    <td className="mono">
                      {ip}
                      {fresh && <span className="row-tag">Baru</span>}
                    </td>
                    <td className="mono">{v.mac}</td>
                    <td>{owners[v.mac.toLowerCase()] ?? '-'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <button
        className="btn small ghost"
        onClick={() => {
          editTables((rt) => {
            rt.arp[d.id] = {}
          })
          useApp.getState().bump()
        }}
      >
        Kosongkan cache ARP
      </button>
    </section>
  )
}

/** Catatan jujur tentang celah desain jaringan contoh ini. */
const DESIGN_NOTES: Record<string, string[]> = {
  sw1: [
    'IP manajemen switch ini (192.168.10.2) berada di VLAN 10 Staf, satu jaringan dengan PC karyawan. Di jaringan sungguhan, alat jaringan biasanya dikelola dari VLAN manajemen tersendiri supaya tidak bisa diutak-atik dari PC biasa.',
  ],
  sw2: ['IP manajemen switch ini (192.168.10.3) berada di VLAN 10 Staf. Sebaiknya dipisah ke VLAN manajemen sendiri.'],
  ap: [
    'IP manajemen access point ini (192.168.10.4) berada di VLAN 10 Staf. Sebaiknya dipisah ke VLAN manajemen sendiri.',
    'Hanya ada satu access point. Kalau mati, semua HP kehilangan Wi-Fi (titik gagal tunggal).',
  ],
  srv: [
    'Satu server menjalankan DNS, file, web intranet, dan chat sekaligus. Kalau server ini mati, semuanya ikut berhenti. Di kantor sungguhan, DNS biasanya punya cadangan di server kedua.',
  ],
  r1: [
    'Hanya ada satu link WAN ke satu penyedia internet. Kalau link ini putus, seluruh kantor kehilangan Internet (titik gagal tunggal).',
    'NAT bukan firewall. NAT memang membuat perangkat di dalam tidak bisa dihubungi langsung dari Internet, tapi tidak memeriksa isi lalu lintas yang keluar.',
  ],
  r2: [
    'Router Inti adalah satu-satunya gateway untuk semua VLAN. Kalau mati, antar-VLAN dan Internet ikut putus (titik gagal tunggal).',
    'Aturan isolasi tamu di sini adalah ACL sederhana: hanya melihat alamat asal dan tujuan. ACL bukan firewall penuh, karena tidak mengingat status koneksi dan tidak memeriksa isi paket.',
  ],
}

/** Penjelasan kapan link cadangan di perangkat ini dipakai. */
export function BackupLinks({ d }: { d: Device }) {
  const net = useApp((s) => s.net)
  const backups = Object.values(net.links).filter((l) => l.role === 'cadangan' && (l.a === d.id || l.b === d.id))
  if (!backups.length) return null
  return (
    <section className="design-note backup-note">
      <h3>Link cadangan</h3>
      {backups.map((l) => {
        const other = net.devices[l.a === d.id ? l.b : l.a]
        const main = Object.values(net.links).find(
          (m) => m.role === 'utama' && ((m.a === l.a && m.b === l.b) || (m.a === l.b && m.b === l.a)),
        )
        const port = l.a === d.id ? l.aPort : l.bPort
        const mainPort = main ? (main.a === d.id ? main.aPort : main.bPort) : ''
        const routed = typeof l.ospfCost === 'number' && typeof main?.ospfCost === 'number'
        return (
          <p key={l.id}>
            Garis putus-putus berlabel Cadangan ke {other?.name} lewat {port}
            {routed
              ? ` (cost OSPF ${l.ospfCost}) tidak dipakai selama link utama ${mainPort} (cost OSPF ${main!.ospfCost}) menyala, karena OSPF memilih jalur dengan total cost terkecil. Kalau link utama putus, OSPF menghitung ulang rute dan lalu lintas pindah ke link cadangan. Coba di menu Gangguan: Kabel putus, ada jalur cadangan.`
              : ` diblokir oleh STP selama link utama ${mainPort} menyala, supaya tidak terjadi loop. Kalau link utama putus, STP membuka port cadangan dan lalu lintas pindah ke sana.`}
          </p>
        )
      })}
    </section>
  )
}

/** Aturan ACL di Router Inti, supaya tombol "Lihat aturan" menunjuk ke isi yang jelas. */
export function AclRules({ d }: { d: Device }) {
  const on = useApp((s) => s.net.services.guestIsolation)
  if (d.id !== 'r2') return null
  const rows: [string, string, string, string, string, string][] = [
    ['Tolak', '192.168.20.0/24', 'VLAN 20 Tamu', '192.168.10.0/24', 'VLAN 10 Staf', on ? 'Aktif' : 'Mati'],
    ['Tolak', '192.168.20.0/24', 'VLAN 20 Tamu', '192.168.30.0/24', 'VLAN 30 Server', on ? 'Aktif' : 'Mati'],
    ['Izinkan', 'Semua', '', 'Semua tujuan lain', 'termasuk Internet', 'Aktif'],
  ]
  return (
    <section id="aturan-acl" tabIndex={-1}>
      <h3>Aturan ACL (isolasi tamu)</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Aksi</th>
              <th>Dari</th>
              <th>Ke</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0] + r[3]}>
                <td>
                  {r[0]}
                  <div className="muted small">{r[5]}</div>
                </td>
                <td>
                  <span className={/\d/.test(r[1]) ? 'mono' : undefined}>{r[1]}</span>
                  {r[2] ? <div className="muted small">{r[2]}</div> : null}
                </td>
                <td>
                  <span className={/\d/.test(r[3]) ? 'mono' : undefined}>{r[3]}</span>
                  <div className="muted small">{r[4]}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Aturan dibaca dari atas ke bawah, dan aturan pertama yang cocok yang dipakai. Karena itu HP Tamu tidak bisa ke
        Server Kantor, tetapi tetap bisa ke Internet.
      </p>
    </section>
  )
}

export function DesignNotes({ d }: { d: Device }) {
  const notes = DESIGN_NOTES[d.id]
  if (!notes) return null
  return (
    <section className="design-note">
      <h3>Celah desain yang perlu diketahui</h3>
      <ul className="plain">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  )
}

/** Isi jendela tabel jaringan: tabel MAC, cache ARP, tabel routing, NAT, dan cache DNS. */
export function NetworkTables() {
  const view = useTableView()
  const RT = view.rt
  const net = useApp((s) => s.net)
  const owners = macOwners(net)
  const bridges = Object.values(net.devices).filter((d) => isBridge(d))
  const routers = Object.values(net.devices).filter((d) => isRouter(d))
  const arpDevs = Object.values(net.devices).filter((d) => Object.keys(RT.arp[d.id] ?? {}).length)
  const dns = Object.entries(RT.dns)
  return (
    <div className="net-tables">
      <p className="muted small">
        Isi tabel mengikuti langkah yang sedang tampil: baris baru muncul tepat saat peristiwanya terjadi, dan hilang lagi kalau kamu mundur ke langkah sebelumnya. Isinya tetap tersimpan di antara pengiriman, jadi pengiriman kedua tidak perlu ARP broadcast dan switch tidak perlu flooding lagi.
      </p>
      <button
        className="btn small"
        onClick={() => {
          editTables(clearRuntime)
          useApp.getState().bump()
          useApp.getState().toast('Tabel MAC, cache ARP, tabel NAT, dan cache DNS dikosongkan.', 'info')
        }}
      >
        Kosongkan semua tabel
      </button>

      <h3>Tabel MAC (switch dan access point)</h3>
      {bridges.map((b) => {
        const rows = Object.entries(RT.mac[b.id] ?? {})
        return (
          <div key={b.id} className="tbl-block">
            <h4>{b.name}</h4>
            {rows.length === 0 ? (
              <p className="muted small">Kosong.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>MAC</th>
                      <th>Port</th>
                      <th>Milik</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([mac, v]) => {
                      const fresh = view.freshMac.has(`${b.id}|${mac}`)
                      return (
                        <tr key={mac} className={fresh ? 'flash-new' : undefined}>
                          <td className="mono">
                            {mac}
                            {fresh && <span className="row-tag">Baru</span>}
                          </td>
                          <td className="mono">{v.port}</td>
                          <td>{owners[mac.toLowerCase()] ?? '-'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}

      <h3>Cache ARP</h3>
      {arpDevs.length === 0 && <p className="muted small">Kosong. Kirim paket untuk melihat ARP bekerja.</p>}
      {arpDevs.map((d) => (
        <div key={d.id} className="tbl-block">
          <h4>{d.name}</h4>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>IP</th>
                  <th>MAC</th>
                  <th>Milik</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(RT.arp[d.id]).map(([ip, v]) => {
                  const fresh = view.freshArp.has(`${d.id}|${ip}`)
                  return (
                    <tr key={ip} className={fresh ? 'flash-new' : undefined}>
                      <td className="mono">
                        {ip}
                        {fresh && <span className="row-tag">Baru</span>}
                      </td>
                      <td className="mono">{v.mac}</td>
                      <td>{owners[v.mac.toLowerCase()] ?? '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <h3>Tabel routing</h3>
      <p className="muted small">Tabel routing tidak diisi oleh paket yang lewat. Isinya hanya berubah saat topologi berubah, misalnya link putus atau router mati, dan langsung dihitung ulang oleh OSPF saat itu juga.</p>
      {routers.map((r) => {
        const rows = routingTable(net, r.id)
        return (
          <div key={r.id} className="tbl-block">
            <h4>{r.name}</h4>
            {rows.length === 0 ? (
              <p className="muted small">Kosong (router mati).</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Kode</th>
                      <th>Jaringan</th>
                      <th>Lewat</th>
                      <th>Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x, i) => (
                      <tr key={i}>
                        <td className="mono">{x.type}</td>
                        <td className="mono">{`${x.net}/${x.prefix}`}</td>
                        <td className="mono">{`${x.via ?? 'langsung'} (${x.iface.name})`}</td>
                        <td className="mono">{x.type === 'S' ? '-' : x.type === 'O' ? `${x.pathCost} + ${x.destCost} = ${x.cost}` : x.cost}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}

      <h3>Tabel NAT/PAT (Router Utama)</h3>
      {!net.services.nat && <p className="bad-t">NAT sedang dimatikan.</p>}
      <NatRows />

      <h3>Cache DNS (Server Kantor)</h3>
      {dns.length === 0 ? (
        <p className="muted small">Kosong. Buka website di Internet dari PC staf untuk mengisinya.</p>
      ) : (
        <ul className="plain">
          {dns.map(([name, v]) => (
            <li key={name} className="mono">{`${name} = ${v.ip}`}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

const pt = (ip: string, p?: number) => (p === undefined ? ip : `${ip}:${p}`)
const protoName = (p: string) => (/^TCP 443/.test(p) ? 'TCP 443 (HTTPS)' : /^UDP 53/.test(p) ? 'UDP 53 (DNS)' : p)

function NatRow({ e, tag }: { e: NatEntry; tag?: 'new' | 'hit' }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={`nat-card${tag === 'new' ? ' flash-new' : tag === 'hit' ? ' flash-hit' : ''}`}>
      <div className="nat-card-top">
        {tag === 'new' && <span className="row-tag">Baru dibuat</span>}
        {tag === 'hit' && <span className="row-tag">Dicocokkan</span>}
        <span className={`state ${e.state === 'aktif' ? 'on' : 'off'}`}>{e.state === 'aktif' ? 'Aktif' : 'Selesai'}</span>
        <span className="muted small">{protoName(e.proto)}</span>
      </div>
      <dl className="nat-map">
        <dt>Dalam</dt>
        <dd className="mono">{pt(e.inside, e.insidePort)}</dd>
        <dt>Luar</dt>
        <dd className="mono">{pt(e.outside, e.outsidePort)}</dd>
        <dt>Tujuan</dt>
        <dd className="mono">
          {pt(e.dest, e.destPort)}
          {isDocIp(e.dest) && <em className="docip"> alamat contoh</em>}
        </dd>
      </dl>
      <button className="row-btn small" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Tutup penjelasan' : 'Apa arti baris ini?'}
      </button>
      {open && (
        <p className="row-explain small">
          Paket dari {pt(e.inside, e.insidePort)} keluar ke Internet sebagai {pt(e.outside, e.outsidePort)}. Balasan yang datang untuk {pt(e.outside, e.outsidePort)} diteruskan kembali ke {pt(e.inside, e.insidePort)}.{' '}
          {e.state === 'aktif' ? 'Alur ini masih berjalan.' : 'Alur ini sudah tuntas; pemetaan akan kedaluwarsa kalau tidak dipakai lagi.'}
        </p>
      )}
    </li>
  )
}

function NatTable({ rows, view }: { rows: NatEntry[]; view: ReturnType<typeof viewTables> }) {
  return (
    <ul className="nat-list" aria-label="Baris tabel NAT">
      {rows.map((e) => (
        <NatRow key={e.key} e={e} tag={view.freshNat.has(e.key) ? 'new' : view.hitNat.has(e.key) ? 'hit' : undefined} />
      ))}
    </ul>
  )
}

/** Kenapa tabel NAT masih kosong untuk perjalanan yang sedang tampil. */
function natEmptyReason(finished: boolean): string {
  const t = viewTrip()
  if (!t) return 'Belum ada pemetaan NAT. Pemetaan baru dibuat saat paket dari dalam kantor tiba di Router Utama dan keluar ke Internet.'
  if (t.natUsed) return 'Belum ada pemetaan NAT. Paket ini nanti keluar ke Internet, tetapi pemetaannya baru dibuat tepat saat paket tiba di Router Utama.'
  // Penyebab gagal baru diungkap setelah paket benar-benar berhenti, supaya tidak membocorkan jawaban tebakan.
  if (!t.ok && !finished) return 'Belum ada pemetaan NAT. Pemetaan baru dibuat kalau paket tiba di Router Utama dan keluar ke Internet.'
  if (!t.ok && t.fail?.code === 'acl-guest') return 'Belum ada pemetaan NAT. Paket ini diblokir di Router Inti sebelum mencapai Router Utama, jadi tidak pernah melewati NAT.'
  if (!t.ok) return 'Belum ada pemetaan NAT. Paket ini berhenti sebelum keluar ke Internet, jadi tidak melewati NAT.'
  return 'Belum ada pemetaan NAT. Paket ini tetap di dalam jaringan kantor, dan NAT hanya terjadi saat paket keluar ke Internet lewat Router Utama.'
}

export function NatRows({ compact = false }: { compact?: boolean }) {
  const view = useTableView()
  const nat = view.rt.nat
  const cur = nat.filter((e) => view.tripNat.has(e.key))
  const old = nat.filter((e) => !view.tripNat.has(e.key))
  const tripShown = !!viewTrip()
  const finished = useApp((s) => !!s.log.trip && !s.log.running && !s.log.stopped)
  const main = tripShown ? cur : nat
  return (
    <div className="nat-rows">
      {main.length === 0 ? <p className="muted small nat-empty">{natEmptyReason(finished)}</p> : <NatTable rows={main} view={view} />}
      {tripShown && old.length > 0 && (
        <details className="nat-old">
          <summary>Pemetaan dari pengiriman sebelumnya ({old.length}, sudah selesai)</summary>
          <NatTable rows={old} view={view} />
        </details>
      )}
      {!compact && nat.length > 0 && (
        <p className="muted small">
          Status Aktif berarti alurnya masih berjalan. Setelah alur tuntas statusnya Selesai, dan router akan menghapus pemetaan yang tidak dipakai lagi setelah beberapa waktu. Tekan “Apa arti baris ini?” untuk penjelasan barisnya.
        </p>
      )}
    </div>
  )
}
