'use strict';
// Camera and sensor database. It replaces fSpy's cameraPresets (build.js points the solver at
// window.fspyCameraPresets), so every entry works with the original solver, the advanced panel and
// saved projects. The 26 original ids are kept; their values are unchanged except Micro Four Thirds,
// which fSpy listed as 17.3 x 14 mm (the format is 17.3 x 13 mm).
// Sensor sizes are the active image area in millimetres, landscape. Entries marked approx are
// derived from the lens' real focal length and its 35 mm equivalent (sensor diagonal =
// 43.27 x f / f35), the way phone and drone makers specify them; use them as a starting point.
// match: regular expression tested against the EXIF "Make Model" of a photo.
(function(root){
  const C={formats:'Generic formats',ff:'Full frame',apsc:'APS-C / APS-H',mft:'Micro Four Thirds',medium:'Medium format',
    compact:'Compact and 1-inch',cinema:'Cinema',phone:'Phones (main camera)',phone2:'Phones (other lenses)',drone:'Drones',action:'Action cameras',film:'Film'};
  // [id, name, width, height, category, match, approx]
  const rows=[
    ['35_mm_film','35 mm film / full frame',36,24,'formats'],
    ['aps-c','APS-C DSLR (Canon)',22.3,14.9,'formats'],
    ['aps_c_23','APS-C (Nikon, Sony, Fujifilm, Pentax)',23.5,15.6,'formats'],
    ['aps_h','APS-H',27.9,18.6,'formats'],
    ['micro_4_3rds','Micro Four Thirds',17.3,13,'formats'],
    ['one_inch','1-inch type',13.2,8.8,'formats'],
    ['two_thirds_inch','2/3-inch type',8.8,6.6,'formats'],
    ['one_1_7_inch','1/1.7-inch type',7.6,5.7,'formats'],
    ['one_2_3_inch','1/2.3-inch type',6.17,4.55,'formats'],
    ['super_35','Super 35 (4-perf)',24.89,18.66,'formats'],
    ['super_16','Super 16',12.52,7.41,'formats'],
    ['medium_44','Medium format 44 x 33',43.8,32.9,'formats'],
    ['medium_54','Medium format 54 x 40',53.4,40,'formats'],

    ['canon_1ds','Canon 1DS',36,24,'ff'],
    ['canon_5d','Canon 5D',36,24,'ff',/Canon EOS 5D/i],
    ['canon_eos_r_ff','Canon EOS R5, R6, R8, R3, R, RP',36,24,'ff',/Canon EOS R(3|5|6|8|P)?( Mark II)?$/i],
    ['canon_6d','Canon EOS 6D / 6D Mark II',35.8,23.9,'ff',/Canon EOS 6D/i],
    ['nikon_d3s','Nikon D3S',36,23.9,'ff'],
    ['nikon_z_ff','Nikon Z5, Z6, Z7, Z8, Z9, Zf',35.9,23.9,'ff',/NIKON Z ?(5|6|7|8|9|f)(_2|II)?$/i],
    ['nikon_d_ff','Nikon D610, D750, D780, D810, D850',35.9,24,'ff',/NIKON D(6[0-9]0|750|780|810|850|5|6)$/i],
    ['sony_a7','Sony α7, α7R, α7S, α9, α1 series',35.9,24,'ff',/ILCE-(7|9|1)/i],
    ['sony_fx3','Sony FX3 / FX30 (FX3: full frame)',35.6,23.8,'ff',/ILME-FX3$/i],
    ['panasonic_s','Panasonic Lumix S1, S5',35.6,23.8,'ff',/DC-S(1|5)/i],
    ['leica_ff','Leica M10, M11, Q2, Q3, SL2',36,24,'ff',/LEICA (M1[01]|Q[23]|SL2)/i],

    ['canon_1d','Canon 1D',27.9,18.6,'apsc'],
    ['canon_7d','Canon 7D',22.3,14.9,'apsc'],
    ['canon_60d','Canon 60D',22.3,14.9,'apsc'],
    ['canon_500d','Canon 500D',22.3,14.9,'apsc'],
    ['canon_550d','Canon 550D',22.3,14.9,'apsc'],
    ['canon_600d','Canon 600D',22.3,14.9,'apsc'],
    ['canon_1100d','Canon 1100D',22.2,14.7,'apsc'],
    ['canon_apsc_new','Canon EOS R7, R10, R50, 90D, 250D, M50',22.3,14.8,'apsc',/Canon EOS (R7|R10|R50|R100|90D|80D|77D|250D|200D|M50|M6|850D|2000D|4000D)/i],
    ['nikon_d90','Nikon D90',23.6,15.8,'apsc'],
    ['nikon_d300s','Nikon D300S',23.6,15.8,'apsc'],
    ['nikon_d3100','Nikon D3100',23.1,15.4,'apsc'],
    ['nikon_d5000','Nikon D5000',23.6,15.8,'apsc'],
    ['nikon_d5100','Nikon D5100',23.6,15.6,'apsc'],
    ['nikon_d7000','Nikon D7000',23.6,15.6,'apsc'],
    ['nikon_apsc_new','Nikon Z50, Zfc, Z30, D500, D7500, D5600',23.5,15.7,'apsc',/NIKON (Z ?(50|fc|30)|D500|D7[1-5]00|D5[3-6]00|D3[3-5]00)/i],
    ['sony_a55','Sony A55',23.4,15.6,'apsc'],
    ['sony_a6000','Sony α6000 – α6700, ZV-E10',23.5,15.6,'apsc',/ILCE-6|ZV-E10/i],
    ['fujifilm_x','Fujifilm X-T, X-H, X-S, X-E, X100',23.5,15.6,'apsc',/^FUJIFILM X-/i],
    ['ricoh_gr','Ricoh GR III / IIIx',23.5,15.6,'apsc',/RICOH GR III/i],
    ['pentax_k3','Pentax K-3 / KP / K-70',23.4,15.6,'apsc',/PENTAX K/i],

    ['panasonic_gh','Panasonic GH5, GH6, G9, G85, GX',17.3,13,'mft',/DC-G|DMC-G/i],
    ['olympus_om','OM System OM-1 / Olympus E-M1, E-M5, E-M10',17.3,13,'mft',/(OM-1|E-M1|E-M5|E-M10|E-P7)/i],
    ['bmpcc_4k','Blackmagic Pocket 4K (UHD area)',18.96,10,'mft',/Pocket Cinema Camera 4K/i],

    ['fujifilm_gfx','Fujifilm GFX 50, GFX 100',43.8,32.9,'medium',/GFX/i],
    ['hasselblad_x','Hasselblad X1D, X2D, 907X',43.8,32.9,'medium',/Hasselblad X|X2D|X1D|907X/i],
    ['phase_one_iq4','Phase One IQ4 / Hasselblad H6D-100c',53.4,40,'medium',/IQ4|H6D-100/i],

    ['canon_g7x_mk2','Canon G7X Mark II',13.2,8.8,'compact',/Canon PowerShot G7 X/i],
    ['sony_rx100','Sony RX100 series, ZV-1',13.2,8.8,'compact',/DSC-RX100|ZV-1/i],
    ['canon_g5x','Canon G5 X, G9 X',13.2,8.8,'compact',/Canon PowerShot G(5|9) X/i],
    ['compact_1_2_3','Compact camera 1/2.3-inch',6.17,4.55,'compact'],

    ['red_epic','Red Epic',30,15,'cinema'],
    ['red_epic_2k','Red Epic 2k',11.1,6.24,'cinema'],
    ['red_epic_3k','Red Epic 3k',16.65,9.36,'cinema'],
    ['red_epic_4k','Red Epic 4k',22.2,12.6,'cinema'],
    ['red_komodo','RED Komodo 6K',27.03,14.26,'cinema'],
    ['red_helium','RED Helium 8K S35',29.9,15.77,'cinema'],
    ['red_vv','RED Monstro / V-Raptor 8K VV',40.96,21.6,'cinema'],
    ['arri_mini','ARRI Alexa Mini (open gate)',28.25,18.17,'cinema'],
    ['arri_35','ARRI Alexa 35 (open gate)',27.99,19.22,'cinema'],
    ['arri_lf','ARRI Alexa LF / Mini LF (open gate)',36.7,25.54,'cinema'],
    ['sony_venice','Sony Venice / Venice 2 (full frame)',36,24,'cinema'],
    ['bmpcc_6k','Blackmagic Pocket 6K',23.1,12.99,'cinema',/Pocket Cinema Camera 6K/i],
    ['ursa_46k','Blackmagic URSA Mini Pro 4.6K',25.34,14.25,'cinema'],
    ['ursa_12k','Blackmagic URSA Mini Pro 12K',27.03,14.25,'cinema'],
    ['academy_35','Academy 35 mm',21.95,16,'cinema'],
    ['film_16','16 mm',10.26,7.49,'cinema'],
    ['super_8','Super 8',5.79,4.01,'cinema'],

    ['iphone_6s','iPhone 6S',4.8,3.6,'phone'],
    ['iphone_7_8','iPhone 7 / 8',4.93,3.7,'phone',/iPhone (7|8)/i,1],
    ['iphone_x_12','iPhone X – 12 (wide)',5.66,4.24,'phone',/iPhone (X|XS|XR|11|12)( Pro| mini| Max)*$/i,1],
    ['iphone_13_14','iPhone 13 Pro, 14, 14 Plus (wide)',7.59,5.69,'phone',/iPhone (13 Pro|14( Plus)?$)/i,1],
    ['iphone_15_16','iPhone 15, 16 (wide, 48 MP)',7.94,5.95,'phone',/iPhone 1[56]( Plus)?$/i,1],
    ['iphone_pro_48','iPhone 14 Pro – 16 Pro (wide, 48 MP)',9.9,7.42,'phone',/iPhone 1[456] Pro/i,1],
    ['pixel_6_9','Google Pixel 6 – 9 (wide)',9.43,7.07,'phone',/Pixel [6-9]/i,1],
    ['pixel_4_5','Google Pixel 3 – 5 (wide)',5.62,4.21,'phone',/Pixel [345]/i,1],
    ['galaxy_s','Samsung Galaxy S21 – S24 (wide)',7.79,5.84,'phone',/SM-S9[0-2][16]|SM-G99/i,1],
    ['galaxy_ultra','Samsung Galaxy S22 – S24 Ultra (wide)',9.48,7.11,'phone',/SM-S9[0-2]8/i,1],

    ['iphone_ultrawide','iPhone 11 – 14 ultra wide (13 mm eq.)',4.1,3.08,'phone2',null,1],
    ['iphone_pro_ultrawide','iPhone 15 Pro, 16 ultra wide (13 mm eq.)',5.91,4.43,'phone2',null,1],
    ['iphone_tele_2x','iPhone X – 12 Pro telephoto (52 mm eq.)',3.99,3,'phone2',null,1],
    ['iphone_tele_3x','iPhone 13 Pro, 14 Pro telephoto (77 mm eq.)',4.05,3.04,'phone2',null,1],
    ['iphone_tele_5x','iPhone 15 Pro Max, 16 Pro telephoto (120 mm eq.)',4.52,3.39,'phone2',null,1],

    ['dji_mavic3','DJI Mavic 3 / 3 Pro (Hasselblad, 4/3)',17.3,13,'drone',/FC4170|FC4370|Mavic 3/i],
    ['dji_one_inch','DJI Air 2S, Mavic 2 Pro, Phantom 4 Pro (1-inch)',13.2,8.8,'drone',/FC3411|L1D-20c|FC6310|FC6510/i],
    ['dji_mini_pro','DJI Mini 3 Pro, Mini 4 Pro, Air 3 (1/1.3-inch)',9.6,7.2,'drone',/FC3582|FC8482|FC8282/i,1],
    ['dji_air2','DJI Mavic Air 2 (1/2-inch)',6.4,4.8,'drone',/FC3170/i,1],
    ['dji_mini','DJI Mini, Mini 2, Mini SE (1/2.3-inch)',6.17,4.55,'drone',/FC7303|FC7203|FC2403/i],

    ['gopro_old','GoPro HERO5 – HERO8 (1/2.3-inch)',6.17,4.55,'action',/HERO[5-8]/i],
    ['gopro_new','GoPro HERO9 – HERO13 (1/1.9-inch)',6.74,5.05,'action',/HERO(9|1[0-3])/i,1],
    ['osmo_action','DJI Osmo Action 4 / 5 (1/1.3-inch)',9.6,7.2,'action',null,1],

    ['film_645','Medium format film 6 x 4.5',56,41.5,'film'],
    ['film_66','Medium format film 6 x 6',56,56,'film'],
    ['film_67','Medium format film 6 x 7',69.5,56,'film'],
    ['film_69','Medium format film 6 x 9',84,56,'film'],
    ['film_4x5','Large format 4 x 5 inch',121,97,'film']
  ];
  // EXIF model names for the original fSpy entries.
  const original={canon_1d:/EOS-1D( Mark I[IV]+ ?N?)?$/i,canon_1ds:/EOS-1Ds/i,canon_7d:/EOS 7D/i,canon_60d:/EOS 60D/i,canon_500d:/EOS 500D|Rebel T1i|Kiss X3/i,
    canon_550d:/EOS 550D|Rebel T2i|Kiss X4/i,canon_600d:/EOS 600D|Rebel T3i|Kiss X5/i,canon_1100d:/EOS 1100D|Rebel T3$|Kiss X50/i,nikon_d3s:/NIKON D3S/i,
    nikon_d90:/NIKON D90/i,nikon_d300s:/NIKON D300S/i,nikon_d3100:/NIKON D3100/i,nikon_d5000:/NIKON D5000/i,nikon_d5100:/NIKON D5100/i,nikon_d7000:/NIKON D7000/i,
    sony_a55:/SLT-A55/i,iphone_6s:/iPhone 6s/i};
  rows.forEach(r=>{if(!r[5]&&original[r[0]])r[5]=original[r[0]];});
  const presets={};
  rows.forEach(r=>{presets[r[0]]={displayName:r[1],sensorWidth:r[2],sensorHeight:r[3],category:C[r[4]],approximate:!!r[6]};
    if(r[5])Object.defineProperty(presets[r[0]],'match',{value:r[5],enumerable:false});});
  root.fspyCameraPresets=presets;
  root.fspyCameraCategories=Object.keys(C).map(k=>C[k]);
  // Common focal lengths (35 mm equivalent), for the "close to" hint.
  root.fspyCommonFocals=[12,14,16,18,20,24,28,35,40,50,55,70,85,100,105,135,200];
})(typeof window!=='undefined'?window:this);
