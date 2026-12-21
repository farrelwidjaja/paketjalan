# PaketJalan

Simulasi jaringan komputer 3D interaktif untuk belajar: kirim paket dan lihat rutenya hop demi hop, buka isi header (IP, MAC, TTL, NAT), putuskan kabel atau matikan router lalu perbaiki, ikuti tur, kerjakan misi dan kuis, atau rakit jaringan sendiri.

Coba langsung: https://paketjalan.vercel.app/

Semua berjalan di browser. Tidak ada login, database, atau pelacakan. Progres dan pengaturan disimpan di `localStorage` perangkatmu sendiri.

## Teknologi

- Vite, React 19, TypeScript
- three.js lewat React Three Fiber, drei, dan postprocessing
- SVG untuk peta 2D
- zustand untuk keadaan aplikasi
- Deploy di Vercel

## Menjalankan

```bash
npm install
npm run dev      # mode pengembangan
npm test         # uji mesin simulasi, tampilan, dan latihan
npm run build    # build produksi ke folder dist
npm run preview  # pratinjau hasil build
```

## Struktur

- `src/sim` — mesin simulasi murni (alamat IP, tabel MAC, VLAN, STP, OSPF, NAT, DHCP, DNS, skenario gangguan, misi). Diuji lewat `tests/engine.test.ts`.
- `src/three` — tampilan 3D (three.js lewat React Three Fiber).
- `src/view2d` — tampilan peta 2D (SVG), juga dipakai otomatis bila perangkat tidak mendukung WebGL.
- `src/state` — penyimpanan keadaan aplikasi; `tables.ts` menurunkan isi tabel (MAC, ARP, NAT) dari langkah yang sedang tampil.
- `src/practice` — mode latihan: katalog berjenjang, pertanyaan prediksi, diagnosis gangguan, drill hitungan, dan progres lokal.
- `src/anim` — pemutar langkah paket (maju, mundur, ulang, jeda, batal).
- `src/ui` — panel, formulir, tur, misi, kuis, kartu konsep, mode bangun.

Alamat publik memakai rentang dokumentasi (RFC 5737), jadi bukan alamat sungguhan.
