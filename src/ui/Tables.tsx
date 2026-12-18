import { useApp, RT } from '../state/store.ts'
import { routingTable, isRouter, isBridge, clearRuntime } from '../sim/engine.ts'
import type { Device, Net } from '../sim/types.ts'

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
  useApp((s) => s.rev)
  const rows = Object.entries(RT.arp[d.id] ?? {})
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
              {rows.map(([ip, v]) => (
                <tr key={ip}>
                  <td className="mono">{ip}</td>
                  <td className="mono">{v.mac}</td>
                  <td>{owners[v.mac.toLowerCase()] ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button
        className="btn small ghost"
        onClick={() => {
          RT.arp[d.id] = {}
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
  useApp((s) => s.rev)
  const net = useApp((s) => s.net)
  const owners = macOwners(net)
  const bridges = Object.values(net.devices).filter((d) => isBridge(d))
  const routers = Object.values(net.devices).filter((d) => isRouter(d))
  const arpDevs = Object.values(net.devices).filter((d) => Object.keys(RT.arp[d.id] ?? {}).length)
  const dns = Object.entries(RT.dns)
  return (
    <div className="net-tables">
      <p className="muted small">
        Tabel ini terisi saat paket berjalan dan tetap tersimpan di antara pengiriman. Karena itu pengiriman kedua tidak perlu ARP broadcast dan switch tidak perlu flooding lagi. Kosongkan untuk melihat proses belajar dari awal.
      </p>
      <button
        className="btn small"
        onClick={() => {
          clearRuntime(RT)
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
                    {rows.map(([mac, v]) => (
                      <tr key={mac}>
                        <td className="mono">{mac}</td>
                        <td className="mono">{v.port}</td>
                        <td>{owners[mac.toLowerCase()] ?? '-'}</td>
                      </tr>
                    ))}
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
                {Object.entries(RT.arp[d.id]).map(([ip, v]) => (
                  <tr key={ip}>
                    <td className="mono">{ip}</td>
                    <td className="mono">{v.mac}</td>
                    <td>{owners[v.mac.toLowerCase()] ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <h3>Tabel routing</h3>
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

export function NatRows() {
  useApp((s) => s.rev)
  const nat = RT.nat
  if (nat.length === 0) return <p className="muted small">Masih kosong. Kirim paket dari dalam kantor ke Internet untuk mengisinya.</p>
  const pt = (ip: string, p?: number) => (p === undefined ? ip : `${ip}:${p}`)
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Dalam (IP:port)</th>
            <th>Luar (IP:port)</th>
            <th>Tujuan</th>
          </tr>
        </thead>
        <tbody>
          {nat.map((e, i) => (
            <tr key={i}>
              <td className="mono">{pt(e.inside, e.insidePort)}</td>
              <td className="mono">{pt(e.outside, e.outsidePort)}</td>
              <td className="mono">
                {pt(e.dest, e.destPort)}
                <div className="muted small">{e.proto}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
