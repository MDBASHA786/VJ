// generate-demo-excel.mjs
// Run with: node generate-demo-excel.mjs
// Output: demo-data/RESQ-AI-Demo-Data.xlsx

import * as XLSX from './backend/node_modules/xlsx/xlsx.mjs';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

XLSX.set_fs(fs);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'demo-data');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const flights = [
  { flightNumber:'UK-901', airline:'Vistara',    origin:'BOM', destination:'DEL', scheduledDep:'2026-11-29T06:00:00Z', scheduledArr:'2026-11-29T07:55:00Z', status:'SCHEDULED', aircraftType:'A320',    aircraftCode:'VT-TNA' },
  { flightNumber:'UK-902', airline:'Vistara',    origin:'DEL', destination:'BLR', scheduledDep:'2026-11-29T09:00:00Z', scheduledArr:'2026-11-29T11:10:00Z', status:'SCHEDULED', aircraftType:'A320',    aircraftCode:'VT-TNB' },
  { flightNumber:'UK-903', airline:'Vistara',    origin:'BLR', destination:'HYD', scheduledDep:'2026-11-29T12:30:00Z', scheduledArr:'2026-11-29T13:35:00Z', status:'SCHEDULED', aircraftType:'A320',    aircraftCode:'VT-TNC' },
  { flightNumber:'UK-904', airline:'Vistara',    origin:'HYD', destination:'MAA', scheduledDep:'2026-11-29T15:00:00Z', scheduledArr:'2026-11-29T16:10:00Z', status:'SCHEDULED', aircraftType:'A321',    aircraftCode:'VT-TND' },
  { flightNumber:'UK-905', airline:'Vistara',    origin:'BOM', destination:'CCU', scheduledDep:'2026-11-29T11:00:00Z', scheduledArr:'2026-11-29T13:30:00Z', status:'DELAYED',   aircraftType:'A321',    aircraftCode:'VT-TNE' },
  { flightNumber:'AI-101', airline:'Air India',  origin:'BOM', destination:'DEL', scheduledDep:'2026-11-29T07:30:00Z', scheduledArr:'2026-11-29T09:30:00Z', status:'SCHEDULED', aircraftType:'B787',    aircraftCode:'VT-ANA' },
  { flightNumber:'AI-202', airline:'Air India',  origin:'DEL', destination:'CCU', scheduledDep:'2026-11-29T10:00:00Z', scheduledArr:'2026-11-29T12:15:00Z', status:'SCHEDULED', aircraftType:'B787',    aircraftCode:'VT-ANB' },
  { flightNumber:'6E-401', airline:'IndiGo',     origin:'BOM', destination:'BLR', scheduledDep:'2026-11-29T08:00:00Z', scheduledArr:'2026-11-29T09:50:00Z', status:'SCHEDULED', aircraftType:'A320neo', aircraftCode:'VT-IZA' },
  { flightNumber:'6E-402', airline:'IndiGo',     origin:'BLR', destination:'DEL', scheduledDep:'2026-11-29T11:00:00Z', scheduledArr:'2026-11-29T13:20:00Z', status:'SCHEDULED', aircraftType:'A320neo', aircraftCode:'VT-IZB' },
  { flightNumber:'SG-501', airline:'SpiceJet',   origin:'BOM', destination:'MAA', scheduledDep:'2026-11-29T09:30:00Z', scheduledArr:'2026-11-29T11:45:00Z', status:'SCHEDULED', aircraftType:'B737',    aircraftCode:'VT-SGH' },
];

const passengers = [
  { bookingId:'BK-UK901-001', passengerId:'PAX001', fullName:'Arjun Sharma',    email:'arjun.sharma@email.com',  flightNumber:'UK-901', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-UK901-002', passengerId:'PAX002', fullName:'Priya Patel',     email:'priya.patel@email.com',   flightNumber:'UK-901', specialNeeds:'WHEELCHAIR',  priority:'ECONOMY'  },
  { bookingId:'BK-UK901-003', passengerId:'PAX003', fullName:'Rahul Mehta',     email:'rahul.mehta@email.com',   flightNumber:'UK-901', specialNeeds:'',           priority:'BUSINESS' },
  { bookingId:'BK-AI101-001', passengerId:'PAX004', fullName:'Sunita Reddy',    email:'sunita.reddy@email.com',  flightNumber:'AI-101', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-AI101-002', passengerId:'PAX005', fullName:'Vikram Singh',    email:'vikram.singh@email.com',  flightNumber:'AI-101', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-6E401-001', passengerId:'PAX006', fullName:'Ananya Krishnan', email:'ananya.k@email.com',      flightNumber:'6E-401', specialNeeds:'VGML',       priority:'ECONOMY'  },
  { bookingId:'BK-6E401-002', passengerId:'PAX007', fullName:'Deepak Nair',     email:'deepak.nair@email.com',   flightNumber:'6E-401', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-UK902-001', passengerId:'PAX008', fullName:'Meera Iyer',      email:'meera.iyer@email.com',    flightNumber:'UK-902', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-UK905-001', passengerId:'PAX009', fullName:'Suresh Kumar',    email:'suresh.kumar@email.com',  flightNumber:'UK-905', specialNeeds:'',           priority:'ECONOMY'  },
  { bookingId:'BK-SG501-001', passengerId:'PAX010', fullName:'Kavitha Rao',     email:'kavitha.rao@email.com',   flightNumber:'SG-501', specialNeeds:'',           priority:'ECONOMY'  },
];

const crew = [
  { crewId:'CR001', name:'Capt. Ajay Kumar',   qualification:'PILOT',      assignedFlight:'UK-901', dutyStart:'2026-11-29T05:00:00Z', dutyEnd:'2026-11-29T14:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR002', name:'FO Preethi Nair',    qualification:'CO_PILOT',   assignedFlight:'UK-901', dutyStart:'2026-11-29T05:00:00Z', dutyEnd:'2026-11-29T14:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR003', name:'Meena Sharma',       qualification:'CABIN_CREW', assignedFlight:'UK-901', dutyStart:'2026-11-29T05:30:00Z', dutyEnd:'2026-11-29T14:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR004', name:'Capt. Suresh Iyer',  qualification:'PILOT',      assignedFlight:'AI-101', dutyStart:'2026-11-29T06:30:00Z', dutyEnd:'2026-11-29T16:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR005', name:'FO Deepa Rao',       qualification:'CO_PILOT',   assignedFlight:'AI-101', dutyStart:'2026-11-29T06:30:00Z', dutyEnd:'2026-11-29T16:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR006', name:'Capt. Vinod Mehta',  qualification:'PILOT',      assignedFlight:'6E-401', dutyStart:'2026-11-29T07:00:00Z', dutyEnd:'2026-11-29T16:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR007', name:'FO Sangeetha K',     qualification:'CO_PILOT',   assignedFlight:'6E-401', dutyStart:'2026-11-29T07:00:00Z', dutyEnd:'2026-11-29T16:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR008', name:'Capt. Leela Devi',   qualification:'PILOT',      assignedFlight:'UK-902', dutyStart:'2026-11-29T08:00:00Z', dutyEnd:'2026-11-29T18:00:00Z', availability:'AVAILABLE', baseLocation:'DEL' },
  { crewId:'CR009', name:'Capt. Ramesh Nair',  qualification:'PILOT',      assignedFlight:'SG-501', dutyStart:'2026-11-29T08:30:00Z', dutyEnd:'2026-11-29T18:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
  { crewId:'CR010', name:'FO Kavya Singh',     qualification:'CO_PILOT',   assignedFlight:'SG-501', dutyStart:'2026-11-29T08:30:00Z', dutyEnd:'2026-11-29T18:00:00Z', availability:'AVAILABLE', baseLocation:'BOM' },
];

const assets = [
  { code:'VT-TNA',      type:'AIRCRAFT', subtype:'A320',     location:'BOM', healthScore:98,  status:'OPERATIONAL' },
  { code:'VT-TNB',      type:'AIRCRAFT', subtype:'A320',     location:'DEL', healthScore:95,  status:'OPERATIONAL' },
  { code:'VT-TNC',      type:'AIRCRAFT', subtype:'A320',     location:'BLR', healthScore:97,  status:'OPERATIONAL' },
  { code:'VT-TND',      type:'AIRCRAFT', subtype:'A321',     location:'HYD', healthScore:92,  status:'OPERATIONAL' },
  { code:'VT-TNE',      type:'AIRCRAFT', subtype:'A321',     location:'BOM', healthScore:74,  status:'DEGRADED'    },
  { code:'VT-ANA',      type:'AIRCRAFT', subtype:'B787',     location:'BOM', healthScore:99,  status:'OPERATIONAL' },
  { code:'VT-ANB',      type:'AIRCRAFT', subtype:'B787',     location:'DEL', healthScore:96,  status:'OPERATIONAL' },
  { code:'VT-IZA',      type:'AIRCRAFT', subtype:'A320neo',  location:'BOM', healthScore:99,  status:'OPERATIONAL' },
  { code:'RWY-BOM-27L', type:'RUNWAY',   subtype:'PRIMARY',  location:'BOM', healthScore:100, status:'OPERATIONAL' },
  { code:'RWY-BOM-27R', type:'RUNWAY',   subtype:'PRIMARY',  location:'BOM', healthScore:100, status:'OPERATIONAL' },
  { code:'RWY-DEL-28',  type:'RUNWAY',   subtype:'PRIMARY',  location:'DEL', healthScore:100, status:'OPERATIONAL' },
  { code:'RWY-HYD-09L', type:'RUNWAY',   subtype:'PRIMARY',  location:'HYD', healthScore:65,  status:'MAINTENANCE' },
  { code:'GATE-BOM-A1', type:'GATE',     subtype:'DOMESTIC', location:'BOM', healthScore:100, status:'OPERATIONAL' },
  { code:'GATE-BOM-A2', type:'GATE',     subtype:'DOMESTIC', location:'BOM', healthScore:100, status:'OPERATIONAL' },
  { code:'GATE-HYD-D2', type:'GATE',     subtype:'DOMESTIC', location:'HYD', healthScore:40,  status:'FAULTED'     },
];

const wb = XLSX.utils.book_new();

// Sheet name must exactly match entity type (case-insensitive match in backend)
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flights),    'FLIGHTS');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(passengers), 'PASSENGERS');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(crew),       'CREW');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assets),     'ASSETS');

const outFile = path.join(outDir, 'RESQ-AI-Demo-Data.xlsx');
XLSX.writeFile(wb, outFile);
console.log(`Created: ${outFile}`);
console.log('Sheets: FLIGHTS (10), PASSENGERS (10), CREW (10), ASSETS (15)');
