export interface SourcedHardwareLink {
  vendorName: string;
  productLink: string;
  linkNote?: string;
}

export const SOURCED_HARDWARE_LINKS: Record<number, SourcedHardwareLink> = {
  // Category 1 — Workstation PCs
  1: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/asus-dual-graphics-card-rtx5060ti-o16g',
  },
  2: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/gigabyte-windforce-graphics-card-gv-n5060wf2-8gd',
  },
  3: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/asus-dual-graphics-card-rtx3050-o6g',
  },
  4: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/amd-ryzen-9-9900x-100-100000662wof-desktop-processor',
  },
  5: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/amd-ryzen-7-9700x-100-100001404wof-desktop-processor',
  },
  6: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/amd-ryzen-5-9600x-100-100001405wof-desktop-processor',
  },
  7: {
    vendorName: 'primeabgb.com',
    productLink: 'https://www.primeabgb.com/buy-online-price-india/ram-memory/?filters=ram-speed%5B6000-mhz%5D',
    linkNote: 'Filter: 64GB (2x32GB) DDR5-6000 EXPO kits',
  },
  8: {
    vendorName: 'primeabgb.com',
    productLink: 'https://www.primeabgb.com/buy-online-price-india/ram-memory/?filters=ram-speed%5B6000-mhz%5D',
    linkNote: 'Filter: 32GB (2x16GB) DDR5-6000 CL30 EXPO kits',
  },
  9: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/wd-black-sn850x-2tb-nvme-ssd-wds200t2x0e',
  },
  10: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/wd-blue-sn580-2tb-nvme-ssd-wds200t3b0e',
  },
  11: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/msi-b650m-gaming-plus-wifi-motherboard',
  },
  12: {
    vendorName: 'vedantcomputers.com',
    productLink: 'https://www.vedantcomputers.com/arctic-freezer-36-acfre00121a',
  },
  13: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/deepcool-850w-gold-modular-smps-r-pn850m-fc0b-jgin',
  },
  14: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/msi-mag-a750gl-pcie5-gold-modular-smps',
  },
  15: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/msi-mag-forge-120a-airflow-mid-tower-cabinet',
  },

  // Category 2 — Displays, power, mounts
  16: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/lg-27-inch-monitor-27up650-w',
  },
  17: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=LG+24MR400-B+24+inch+100Hz+IPS+monitor',
  },
  18: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=Calibrite+Display+Pro+HL+colorimeter',
  },
  19: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=dual+monitor+gas+spring+vesa+arm+mount',
  },
  20: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=APC+Easy+UPS+SRV+6kVA+online+Chennai',
  },
  21: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=Belkin+6+socket+surge+protector+strip',
  },
  22: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=VESA+certified+DisplayPort+1.4+cable+2m',
  },

  // Category 3 — Peripherals, pen tablets, headsets, QA
  23: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/logitech-g402-hyperion-fury-mouse-910-004070',
  },
  24: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/redragon-kumara-k552-tkl-mechanical-red-switch-keyboard',
  },
  25: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=extended+desk+mat+900x400x4mm',
  },
  26: {
    vendorName: 'computerspace.in',
    productLink: 'https://computerspace.in/collections/wacom',
  },
  27: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=Wacom+CTL-6100+replacement+pen+nibs+drawing+glove',
  },
  28: {
    vendorName: 'bajaao.com',
    productLink: 'https://www.bajaao.com/products/audio-technica-ath-m20x-headphones',
  },
  29: {
    vendorName: 'tpstech.in',
    productLink: 'https://www.tpstech.in/products/tp-link-uh720-usb-hub',
  },
  30: {
    vendorName: 'mdcomputers.in',
    productLink: 'https://mdcomputers.in/product/logitech-webcam-c922-pro-stream',
  },
  31: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=Xbox+Wireless+Controller+DualSense+PC',
  },

  // Category 4 — Storage and network
  32: {
    vendorName: 'nationalpc.in',
    productLink: 'https://nationalpc.in/network-attached-storage/synology-diskstation-ds923-4-drive-bays',
  },
  33: {
    vendorName: 'vplak.com',
    productLink: 'https://www.vplak.com/synology-e10g22-t1-mini-ethernet-module-p11229',
  },
  34: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=WD+Red+SN700+1TB+NVMe+NAS+SSD',
  },
  35: {
    vendorName: 'vishalperipherals.com',
    productLink: 'https://vishalperipherals.com/products/seagate-ironwolf-8tb-internal-sata-hard-drive',
  },
  36: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=Seagate+Expansion+8TB+External+HDD',
  },
  37: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=TRENDnet+TEG-S50204+2.5GbE+switch',
  },
  38: {
    vendorName: 'tpstech.in',
    productLink: 'https://www.tpstech.in/products/tp-link-er605-omada-gigabit-vpn-wired-single-band-router-gateway',
    linkNote: 'EAP650 AP: https://www.tpstech.in/products/tp-link-eap650-dual-band-wifi6-ceiling-mount-access-point',
  },
  39: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=D-Link+Cat6+305m+24+port+patch+panel+Chennai',
  },
  40: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=Valrack+9U+wall+mount+rack+APC+2kVA+online+UPS+Chennai',
  },
  41: {
    vendorName: 'airtel.in',
    productLink: 'https://www.airtel.in/business/b2b/internet-leased-line',
  },

  // Category 5 — Audio production and acoustics
  42: {
    vendorName: 'bajaao.com',
    productLink: 'https://www.bajaao.com/products/rode-nt1-5th-generation-large-diaphragm-cardioid-studio-condenser-microphone',
    linkNote: 'Focusrite/Kali/DT770 collection: https://www.bajaao.com/collections/focusrite',
  },
  43: {
    vendorName: 'bajaao.com',
    productLink: 'https://www.bajaao.com/collections/acoustic-treatment',
  },

  // Category 6 — Day-1 spares
  44: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=iFixit+Essential+Electronics+Toolkit+India',
  },

  // Category 7 — Software licences and registration
  45: {
    vendorName: 'microsoft.com',
    productLink: 'https://www.microsoft.com/en-in/d/windows-11-pro/dg7gmgf0d8h4',
  },
  46: {
    vendorName: 'mca.gov.in',
    productLink: 'https://www.mca.gov.in/',
  },

  // Category 8 — Furniture, HVAC, power, security, fit-out
  47: {
    vendorName: 'greensoul.online',
    productLink: 'https://www.greensoul.online/products/green-soul-zodiac-pro-series-high-back-mesh-office-chair',
  },
  48: {
    vendorName: 'amazon.in',
    productLink: 'https://www.amazon.in/s?k=6+seater+conference+table+office+chairs+India',
  },
  49: {
    vendorName: 'daikinindia.com',
    productLink: 'https://www.daikinindia.com/product-category/splitac/premium-series/ATKM53XV',
  },
  50: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=Havells+3+phase+DB+office+interior+electrical+Chennai',
  },
  51: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=Kirloskar+15+kVA+silent+diesel+generator+AMF+Chennai',
  },
  52: {
    vendorName: 'dir.indiamart.com',
    productLink: 'https://dir.indiamart.com/search.mp?ss=Hikvision+4+camera+CCTV+biometric+access+control+Chennai',
  },
};
