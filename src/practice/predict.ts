import type { Net, Trip } from '../sim/types.ts'
import { flatSteps, type FlatStep } from '../sim/timeline.ts'
import { nm, other, hostCfg, isRouter, isBridge } from '../sim/engine.ts'
import type { AskQ } from './types.ts'

/** Nama pemilik sebuah MAC (perangkat atau port router). */
function macOwner(net: Net, mac: string): string | null {
  const m = mac.toLowerCase()
  for (const d of Object.values(net.devices)) {
    if (d.mac.toLowerCase() === m) return d.id
    for (const f of d.ifaces ?? []) if (f.mac.toLowerCase() === m) return d.id
  }
  return null
}

/** Tiga pilihan unik, jawaban benar diletakkan di posisi yang ditentukan dari teksnya (tetap sama tiap putaran). */
function arrange(right: string, wrong: [string, string][]): { options: string[]; answer: number; traps: (string | undefined)[] } {
  const seen = new Set<string>([right])
  const uniq: [string, string][] = []
  for (const w of wrong) {
    if (!w[0] || seen.has(w[0])) continue
    seen.add(w[0])
    uniq.push(w)
  }
  const all = uniq.slice(0, 3)
  const pos = right.length % (all.length + 1)
  const options = all.map((w) => w[0])
  const traps: (string | undefined)[] = all.map((w) => w[1])
  options.splice(pos, 0, right)
  traps.splice(pos, 0, undefined)
  return { options, answer: pos, traps }
}

interface Cand {
  idx: number
  prio: number
  q: AskQ
}

/**
 * Pertanyaan prediksi untuk satu perjalanan. Setiap pertanyaan terikat pada satu langkah
 * log dan diajukan sebelum langkah itu tampil. Paling banyak empat pertanyaan supaya tidak melelahkan.
 */
export function buildPredictions(trip: Trip, net: Net, max = 4): Map<number, AskQ> {
  const flat = flatSteps(trip)
  const cands: Cand[] = []
  const used = new Set<string>()
  const add = (kind: string, idx: number, prio: number, q: AskQ) => {
    if (used.has(kind)) return
    used.add(kind)
    cands.push({ idx, prio, q })
  }
  const segOf = (s: FlatStep) => {
    const leg = trip.legs[s.leg]
    return leg.segs[s.at - 1]
  }
  const srcName = nm(net, trip.src)
  const dstName = nm(net, trip.dst)

  for (const s of flat) {
    const leg = trip.legs[s.leg]
    // ARP request: broadcast ke seluruh VLAN.
    if (s.kind === 'arp' && s.title.startsWith('ARP request')) {
      const owner = s.hdr ? s.hdr.dstIp : ''
      add('arp', s.idx, 3, {
        id: `pr-arp`,
        concept: 'arp',
        q: `${nm(net, s.device ?? trip.src)} belum tahu MAC milik ${owner}. Ke siapa pertanyaan ARP ini dikirim?`,
        ...arrange('Ke semua perangkat di VLAN yang sama (broadcast)', [
          ['Langsung ke pemilik IP itu saja', 'Jebakannya: pengirim belum tahu MAC pemilik IP itu, jadi ia tidak bisa mengirim langsung. Itulah alasan ARP ada.'],
          ['Ke Router Utama untuk ditanyakan ke Internet', 'Jebakannya: ARP hanya berlaku di satu jaringan lokal dan tidak pernah melewati router.'],
        ]),
        why: 'Pengirim belum tahu MAC tujuan, jadi ARP request dikirim sebagai broadcast ke MAC ff:ff:ff:ff:ff:ff. Semua perangkat di VLAN itu menerimanya, tetapi hanya pemilik IP yang menjawab.',
        hints: ['Kalau kamu belum tahu nomor kamar teman, kamu bertanya ke siapa?', 'Lihat MAC tujuan di header ARP request: ff:ff:ff:ff:ff:ff artinya semua.'],
        proof: { device: s.device, text: 'MAC tujuan ARP request adalah ff:ff:ff:ff:ff:ff, alamat broadcast.' },
      })
    }
    // MAC tujuan pada hop pertama data.
    if (s.kind === 'switch' && !used.has('mac') && (leg.kind === trip.kind || leg.kind === 'dns')) {
      const seg = segOf(s)
      if (seg && !seg.ctl && seg.hdr.dstMac) {
        const ownerId = macOwner(net, seg.hdr.dstMac)
        if (ownerId) {
          const right = nm(net, ownerId)
          const finalDst = seg.hdr.dstIp
          const finalOwner = Object.values(net.devices).find((d) => d.type !== 'internet' && !isRouter(d) && !isBridge(d) && hostCfg(net, d).ip === finalDst)
          const wrong: [string, string][] = [
            [finalOwner ? finalOwner.name : dstName, `Jebakannya: ${finalOwner ? finalOwner.name : dstName} adalah tujuan akhir (IP tujuan). MAC hanya menunjuk perangkat yang menerima frame di lompatan ini.`],
            [nm(net, s.device!), `Jebakannya: switch hanya meneruskan frame. Switch tidak menjadi tujuan frame data, jadi MAC tujuan bukan milik switch.`],
            [ownerId === 'r2' ? 'Router Utama' : 'Router Inti', 'Jebakannya: router itu tidak berada di jaringan lokal pengirim pada lompatan ini.'],
          ]
          const viaRouter = net.devices[ownerId] && isRouter(net.devices[ownerId])
          add('mac', s.idx, 2, {
            id: 'pr-mac',
            concept: 'mac',
            q: `Frame dari ${nm(net, seg.from)} sedang lewat ${nm(net, s.device!)}. MAC tujuan pada hop ini milik siapa?`,
            ...arrange(right, wrong),
            why: viaRouter
              ? `MAC tujuan ${seg.hdr.dstMac} milik ${right}. Tujuan akhir ${finalDst} ada di jaringan lain, jadi frame diantar dulu ke gateway. IP tujuan tetap ${finalDst}, tetapi MAC menunjuk ke kurir berikutnya.`
              : `MAC tujuan ${seg.hdr.dstMac} milik ${right}, karena tujuannya satu jaringan dan bisa diantar langsung lewat switch.`,
                hints: [
              'MAC hanya dipakai untuk lompatan ke perangkat berikutnya, bukan tujuan akhir.',
              viaRouter ? 'Tujuan akhirnya beda jaringan. Siapa yang harus menerima frame ini lebih dulu?' : 'Tujuan akhirnya satu jaringan, jadi tidak perlu lewat router.',
            ],
            proof: { device: ownerId, text: `Lihat header: MAC tujuan ${seg.hdr.dstMac} adalah milik ${right}.` },
          })
        }
      }
    }
    // Perangkat berikutnya setelah switch (dipakai bila pertanyaan MAC sudah diajukan di switch lain).
    if (s.kind === 'switch' && used.has('mac') && s.link && s.device) {
      const l = net.links[s.link]
      if (l) {
        const nextId = other(l, s.device)
        const neigh: [string, string][] = Object.values(net.links)
          .filter((x) => (x.a === s.device || x.b === s.device) && x.id !== l.id)
          .map((x) => [nm(net, other(x, s.device!)), `Jebakannya: MAC tujuan frame ini tidak tercatat di port menuju ${nm(net, other(x, s.device!))}.`] as [string, string])
        add('next', s.idx, 5, {
          id: 'pr-next',
          concept: 'mac',
          q: `${nm(net, s.device)} menerima frame ini. Ke perangkat mana frame diteruskan berikutnya?`,
          ...arrange(nm(net, nextId), neigh),
          why: `${nm(net, s.device)} membaca MAC tujuan dan mengirim frame lewat port yang menuju ${nm(net, nextId)}. Switch tidak membuka alamat IP.`,
            hints: ['Switch melihat MAC tujuan, lalu memilih satu port.', `MAC tujuan frame ini mengarah ke ${nm(net, nextId)} atau perangkat di belakangnya.`],
          proof: { link: l.id, device: nextId, text: `Frame keluar lewat link menuju ${nm(net, nextId)}.` },
        })
      }
    }
    // TTL berkurang di router.
    if (s.kind === 'route' && s.device) {
      const sw = flat.find((x) => x.kind === 'switch' && x.idx < s.idx)
      add('ttl', s.idx, 4, {
        id: 'pr-ttl',
        concept: 'gateway',
        q: `Paket sampai di ${nm(net, s.device)}. Di perangkat mana TTL berkurang satu?`,
        ...arrange(nm(net, s.device), [
          [sw ? nm(net, sw.device!) : 'Switch Lantai 1', 'Jebakannya: switch bekerja dengan MAC dan tidak menyentuh TTL.'],
          [srcName, `Jebakannya: ${srcName} memberi nilai TTL awal, tetapi tidak menguranginya. Yang mengurangi adalah router di tengah jalan.`],
        ]),
        why: `Setiap router mengurangi TTL satu sebelum meneruskan paket, supaya paket yang tersesat tidak berputar selamanya. Switch tidak mengubah TTL.`,
        hints: ['TTL diubah oleh perangkat yang membaca alamat IP.', 'Switch hanya membaca MAC. Perangkat mana di sini yang membaca IP?'],
        proof: { device: s.device, text: `Di langkah ${nm(net, s.device)}, TTL turun satu.` },
      })
      // IP asal berubah atau tetap? Diajukan di router berikutnya, bukan di langkah yang sama dengan TTL.
      const next = flat[s.idx + 1]
      const natHere = next && next.kind === 'nat' && next.device === s.device
      const ttlAt = cands.find((c) => c.q.id === 'pr-ttl')?.idx
      if (!natHere && !trip.natUsed && ttlAt !== undefined && ttlAt !== s.idx) {
        add('ip', s.idx, 4, {
          id: 'pr-ip-tetap',
          concept: 'ip',
          q: `Saat paket melewati ${nm(net, s.device)}, apakah IP asal berubah atau tetap?`,
          ...arrange('Tetap, yang berganti hanya MAC dan TTL', [
            ['Berubah menjadi IP router', 'Jebakannya: router membuat amplop Ethernet baru (MAC), tetapi alamat IP di dalamnya tidak ia ganti.'],
            ['Berubah menjadi IP publik 203.0.113.2', 'Jebakannya: IP publik hanya dipakai saat paket keluar ke Internet lewat NAT di Router Utama. Paket ini tetap di dalam kantor.'],
          ]),
          why: 'Di dalam jaringan kantor, IP asal dan tujuan tetap sama dari awal sampai akhir. Router hanya membuat amplop Ethernet baru (MAC baru) dan mengurangi TTL.',
            hints: ['IP itu alamat surat, MAC itu nama kurirnya.', 'IP asal hanya berubah kalau paket keluar ke Internet lewat NAT.'],
          proof: { device: s.device, text: 'Bandingkan header sebelum dan sesudah router: IP asal sama.' },
        })
      }
    }
    // NAT keluar: siapa dan kapan.
    if (s.kind === 'nat' && s.title.includes('membuat pemetaan') && s.device) {
      const sender = nm(net, leg.segs[0]?.from ?? trip.src)
      add('nat', s.idx, 1, {
        id: 'pr-nat',
        concept: 'nat',
        q: `Paket dari ${sender} akan keluar ke Internet. Perangkat apa yang membuat pemetaan NAT, dan kapan?`,
        ...arrange(`${nm(net, s.device)}, tepat saat paket tiba dan keluar ke Internet`, [
          [`${sender}, sebelum paket berangkat`, `Jebakannya: ${sender} tidak tahu apa-apa soal IP publik. Ia mengirim dengan IP privatnya sendiri.`],
          ['Router Inti, saat ARP pertama', 'Jebakannya: ARP hanya mencari MAC di jaringan lokal. Router Inti tidak terhubung ke Internet.'],
          ['Switch Lantai 1, saat flooding', 'Jebakannya: switch tidak membaca atau mengganti alamat IP.'],
        ]),
        why: `${nm(net, s.device)} adalah router perbatasan ke Internet. Pemetaan NAT dibuat saat paket benar-benar tiba di sana dan akan keluar, bukan sebelumnya. Perhatikan tabel NAT: barisnya muncul tepat di langkah ini.`,
        hints: ['NAT terjadi di perbatasan antara jaringan kantor dan Internet.', 'Hanya satu router yang punya link ke penyedia internet.'],
        proof: { device: s.device, text: 'Baris baru di tabel NAT muncul di langkah ini.' },
      })
    }
    // NAT balik: memakai baris yang sama.
    if (s.kind === 'nat' && s.title === 'NAT menerjemahkan balik' && s.device) {
      add('natback', s.idx, 6, {
        id: 'pr-nat-balik',
        concept: 'nat',
        q: `Balasan dari Internet tiba di ${nm(net, s.device)}. Apa yang dilakukan router dengan tabel NAT?`,
        ...arrange('Mencocokkan baris yang sama, lalu mengembalikan IP dan port privat', [
          ['Membuat baris baru untuk balasan', 'Jebakannya: balasan adalah bagian dari percakapan yang sama, jadi baris lama dipakai lagi.'],
          ['Membuang balasan karena tujuannya IP publik', 'Jebakannya: IP publik itu milik Router Utama sendiri, dan tabel NAT memberi tahu ke mana balasan harus diteruskan.'],
        ]),
        why: 'Balasan ditujukan ke IP publik dan port hasil pemetaan. Router mencari baris yang cocok di tabel NAT dan menerjemahkan tujuan kembali ke IP dan port privat perangkat asal. Tidak ada baris baru.',
        hints: ['Router perlu tahu balasan ini milik perangkat yang mana.', 'Lihat baris tabel NAT yang disorot: port publiknya sama dengan port tujuan balasan.'],
        proof: { device: s.device, text: 'Baris NAT yang sama disorot lagi saat balasan masuk.' },
      })
    }
    // Paket tamu ke VLAN kantor.
    if (s.kind === 'fail' && trip.fail?.code === 'acl-guest') {
      add('acl', s.idx, 0, {
        id: 'pr-acl',
        concept: 'vlan',
        q: `Paket dari ${srcName} (VLAN Tamu) menuju ${dstName}. Apakah paket tamu ini boleh masuk ke VLAN kantor?`,
        ...arrange('Tidak, Router Inti menolaknya dengan aturan ACL', [
          ['Boleh, karena satu gedung', 'Jebakannya: satu gedung bukan berarti satu jaringan. VLAN Tamu sengaja dipisah.'],
          ['Tidak, switch membuangnya karena beda MAC', 'Jebakannya: switch meneruskan frame ke gateway seperti biasa. Yang memutuskan menolak adalah router dengan ACL.'],
        ]),
        why: 'Router Inti punya aturan ACL isolasi tamu: paket dari 192.168.20.0/24 ke VLAN Staf dan VLAN Server ditolak. Tamu tetap boleh ke Internet.',
        hints: ['VLAN Tamu sengaja dipisah dari jaringan kantor.', 'Antar-VLAN harus lewat router, dan router itu punya daftar aturan.'],
        proof: { device: 'r2', text: 'Aturan ACL di Router Inti menolak VLAN 20 ke VLAN 10 dan 30.' },
      })
    }
    // Laptop tanpa DHCP.
    if (s.kind === 'fail' && trip.fail?.code === 'apipa') {
      const ip = hostCfg(net, net.devices[trip.src]).ip ?? '169.254.x.x'
      add('apipa', s.idx, 0, {
        id: 'pr-apipa',
        concept: 'dhcp',
        q: `${srcName} tidak mendapat jawaban dari DHCP. Alamat apa yang dipakainya?`,
        ...arrange(`${ip}, alamat APIPA tanpa gateway`, [
          ['192.168.10.1, alamat gateway', 'Jebakannya: itu alamat Router Inti. Alamat gateway justru diberikan oleh DHCP yang sedang mati.'],
          ['0.0.0.0, tidak punya alamat sama sekali', 'Jebakannya: perangkat tidak diam. Ia membuat alamat cadangan sendiri.'],
          ['203.0.113.2, alamat publik kantor', 'Jebakannya: alamat publik hanya dimiliki Router Utama.'],
        ]),
        why: 'Tanpa jawaban DHCP, perangkat memberi dirinya sendiri alamat 169.254.x.x (APIPA). Alamat ini tidak punya gateway dan DNS, jadi hanya bisa bicara dengan sesama pemilik 169.254.x.x.',
        hints: ['Perangkat tidak diam saja kalau DHCP tidak menjawab.', 'Alamat cadangan itu selalu diawali 169.254.'],
        proof: { device: trip.src, text: `Detail ${srcName} menunjukkan alamat ${ip}.` },
      })
    }
  }
  const pick: Cand[] = []
  const at = new Set<number>()
  for (const c of cands.sort((a, b) => a.prio - b.prio)) {
    if (pick.length >= max || at.has(c.idx)) continue
    at.add(c.idx)
    pick.push(c)
  }
  pick.sort((a, b) => a.idx - b.idx)
  return new Map(pick.map((c) => [c.idx, c.q]))
}
