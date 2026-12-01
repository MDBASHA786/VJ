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

// 1. ASSETS (Aircraft, Trainsets, Runways, Gates, Signals, Tracks, Power)
const assets = [
  { code:'VT-TNA',      type:'AIRCRAFT', subtype:'A320neo',       location:'BOM',  healthScore:98,  status:'OPERATIONAL' },
  { code:'VT-TNB',      type:'AIRCRAFT', subtype:'A320neo',       location:'DEL',  healthScore:95,  status:'OPERATIONAL' },
  { code:'VT-TNC',      type:'AIRCRAFT', subtype:'A320neo',       location:'BLR',  healthScore:97,  status:'OPERATIONAL' },
  { code:'VT-TND',      type:'AIRCRAFT', subtype:'A321neo',       location:'HYD',  healthScore:92,  status:'OPERATIONAL' },
  { code:'VT-TNE',      type:'AIRCRAFT', subtype:'A321neo',       location:'BOM',  healthScore:74,  status:'DEGRADED'    },
  { code:'VT-ANA',      type:'AIRCRAFT', subtype:'B787-8',        location:'BOM',  healthScore:99,  status:'OPERATIONAL' },
  { code:'VT-ANB',      type:'AIRCRAFT', subtype:'B787-8',        location:'DEL',  healthScore:96,  status:'OPERATIONAL' },
  { code:'VT-IZA',      type:'AIRCRAFT', subtype:'A320neo',       location:'BOM',  healthScore:99,  status:'OPERATIONAL' },
  { code:'VT-SPARE1',   type:'AIRCRAFT', subtype:'A320neo Spare', location:'BOM',  healthScore:100, status:'OPERATIONAL' },
  { code:'VT-SPARE2',   type:'AIRCRAFT', subtype:'B737 MAX Spare',location:'DEL',  healthScore:100, status:'OPERATIONAL' },
  { code:'TS-MBP-01',   type:'TRAINSET', subtype:'Vande Bharat',  location:'PUNE', healthScore:94,  status:'OPERATIONAL' },
  { code:'TS-SPARE1',   type:'TRAINSET', subtype:'LHB Express',   location:'CSMT', healthScore:100, status:'OPERATIONAL' },
  { code:'RWY-BOM-27R', type:'RUNWAY',   subtype:'Primary 27R',   location:'BOM',  healthScore:42,  status:'FAULTED'     },
  { code:'RWY-BOM-27L', type:'RUNWAY',   subtype:'Secondary 27L', location:'BOM',  healthScore:100, status:'OPERATIONAL' },
  { code:'RWY-DEL-28',  type:'RUNWAY',   subtype:'Primary 28L',   location:'DEL',  healthScore:100, status:'OPERATIONAL' },
  { code:'GATE-BOM-A1', type:'GATE',     subtype:'Domestic A1',   location:'BOM',  healthScore:100, status:'OPERATIONAL' },
  { code:'GATE-BOM-A2', type:'GATE',     subtype:'Domestic A2',   location:'BOM',  healthScore:82,  status:'DEGRADED'    },
  { code:'SIG-PUNE-01', type:'SIGNAL',   subtype:'Block Signal',  location:'PUNE', healthScore:35,  status:'FAULTED'     },
  { code:'TRK-MBP-01',  type:'TRACK',    subtype:'Mainline 1',    location:'PUNE', healthScore:90,  status:'OPERATIONAL' },
  { code:'PWR-BOM-01',  type:'POWER',    subtype:'Traction Grid', location:'CSMT', healthScore:96,  status:'OPERATIONAL' },
];

// 2. FLIGHTS (mix of DELAYED, CANCELLED, SCHEDULED with delayMinutes)
const flights = [
  { flightNumber:'UK-901', airline:'Vistara',   origin:'BOM', destination:'DEL', scheduledDep:'2026-12-01T06:00:00Z', scheduledArr:'2026-12-01T08:05:00Z', status:'DELAYED',   delayMinutes:65,  aircraftType:'A320neo', aircraftCode:'VT-TNA' },
  { flightNumber:'UK-902', airline:'Vistara',   origin:'DEL', destination:'BLR', scheduledDep:'2026-12-01T09:15:00Z', scheduledArr:'2026-12-01T11:55:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'A320neo', aircraftCode:'VT-TNB' },
  { flightNumber:'UK-903', airline:'Vistara',   origin:'BOM', destination:'BLR', scheduledDep:'2026-12-01T10:30:00Z', scheduledArr:'2026-12-01T12:15:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'A320neo', aircraftCode:'VT-TNC' },
  { flightNumber:'UK-904', airline:'Vistara',   origin:'HYD', destination:'MAA', scheduledDep:'2026-12-01T14:00:00Z', scheduledArr:'2026-12-01T15:15:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'A321neo', aircraftCode:'VT-TND' },
  { flightNumber:'UK-905', airline:'Vistara',   origin:'BOM', destination:'CCU', scheduledDep:'2026-12-01T08:00:00Z', scheduledArr:'2026-12-01T10:40:00Z', status:'CANCELLED', delayMinutes:180, aircraftType:'A321neo', aircraftCode:'VT-TNE' },
  { flightNumber:'AI-101', airline:'Air India', origin:'BOM', destination:'DEL', scheduledDep:'2026-12-01T07:30:00Z', scheduledArr:'2026-12-01T09:40:00Z', status:'DELAYED',   delayMinutes:50,  aircraftType:'B787-8',  aircraftCode:'VT-ANA' },
  { flightNumber:'AI-202', airline:'Air India', origin:'DEL', destination:'CCU', scheduledDep:'2026-12-01T11:00:00Z', scheduledArr:'2026-12-01T13:15:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'B787-8',  aircraftCode:'VT-ANB' },
  { flightNumber:'6E-401', airline:'IndiGo',    origin:'BOM', destination:'HYD', scheduledDep:'2026-12-01T08:45:00Z', scheduledArr:'2026-12-01T10:15:00Z', status:'DELAYED',   delayMinutes:40,  aircraftType:'A320neo', aircraftCode:'VT-IZA' },
  { flightNumber:'6E-402', airline:'IndiGo',    origin:'BOM', destination:'DEL', scheduledDep:'2026-12-01T13:00:00Z', scheduledArr:'2026-12-01T15:10:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'A320neo', aircraftCode:'VT-SPARE1' },
  { flightNumber:'SG-501', airline:'SpiceJet',  origin:'DEL', destination:'BOM', scheduledDep:'2026-12-01T12:30:00Z', scheduledArr:'2026-12-01T14:40:00Z', status:'SCHEDULED', delayMinutes:0,   aircraftType:'B737',    aircraftCode:'VT-SPARE2' },
];

// 3. RAILWAY (Trains for multimodal recovery & Pune/CSMT corridor)
const railway = [
  { trainNumber:'12123', operator:'Central Railway', line:'Mumbai–Pune Intercity', originStation:'CSMT', destStation:'PUNE', scheduledDep:'2026-12-01T07:10:00Z', scheduledArr:'2026-12-01T10:25:00Z', status:'DELAYED',   delayMinutes:45, trainsetCode:'TS-MBP-01' },
  { trainNumber:'12124', operator:'Central Railway', line:'Pune–Mumbai Express',   originStation:'PUNE', destStation:'CSMT', scheduledDep:'2026-12-01T11:00:00Z', scheduledArr:'2026-12-01T14:20:00Z', status:'SCHEDULED', delayMinutes:0,  trainsetCode:'TS-SPARE1' },
  { trainNumber:'22225', operator:'Central Railway', line:'Mumbai–Pune Vande',     originStation:'BOM',  destStation:'PUNE', scheduledDep:'2026-12-01T12:00:00Z', scheduledArr:'2026-12-01T15:00:00Z', status:'SCHEDULED', delayMinutes:0,  trainsetCode:'TS-MBP-01' },
  { trainNumber:'12951', operator:'Western Railway', line:'Mumbai–Delhi Rajdhani', originStation:'BOM',  destStation:'DEL',  scheduledDep:'2026-12-01T16:30:00Z', scheduledArr:'2026-12-02T08:30:00Z', status:'SCHEDULED', delayMinutes:0,  trainsetCode:'TS-SPARE1' },
  { trainNumber:'12007', operator:'Southern Railway',line:'Chennai–Bengaluru Shatabdi', originStation:'MAS', destStation:'SBC', scheduledDep:'2026-12-01T06:00:00Z', scheduledArr:'2026-12-01T11:00:00Z', status:'SCHEDULED', delayMinutes:0, trainsetCode:'TS-SPARE1' },
];

// 4. CREW (ON_DUTY, LIMIT_RISK, and STANDBY at BOM, DEL, PUNE)
const crew = [
  { crewId:'CR001', name:'Capt. Ajay Kumar',   qualification:'PILOT',   assignedFlight:'UK-901', assignedTrain:'',      dutyStart:'2026-12-01T04:00:00Z', dutyEnd:'2026-12-01T16:00:00Z', dutyHoursUsed:11.2, availability:'LIMIT_RISK', baseLocation:'BOM' },
  { crewId:'CR002', name:'FO Preethi Nair',    qualification:'PILOT',   assignedFlight:'UK-901', assignedTrain:'',      dutyStart:'2026-12-01T05:00:00Z', dutyEnd:'2026-12-01T17:00:00Z', dutyHoursUsed:6.5,  availability:'ON_DUTY',    baseLocation:'BOM' },
  { crewId:'CR003', name:'Meena Sharma',       qualification:'CABIN',   assignedFlight:'UK-905', assignedTrain:'',      dutyStart:'2026-12-01T05:00:00Z', dutyEnd:'2026-12-01T17:00:00Z', dutyHoursUsed:10.8, availability:'LIMIT_RISK', baseLocation:'BOM' },
  { crewId:'CR004', name:'Capt. Suresh Iyer',  qualification:'PILOT',   assignedFlight:'AI-101', assignedTrain:'',      dutyStart:'2026-12-01T06:00:00Z', dutyEnd:'2026-12-01T18:00:00Z', dutyHoursUsed:5.0,  availability:'ON_DUTY',    baseLocation:'BOM' },
  { crewId:'CR005', name:'Capt. Vinod Mehta',  qualification:'PILOT',   assignedFlight:'6E-401', assignedTrain:'',      dutyStart:'2026-12-01T06:30:00Z', dutyEnd:'2026-12-01T18:30:00Z', dutyHoursUsed:4.5,  availability:'ON_DUTY',    baseLocation:'BOM' },
  { crewId:'CR006', name:'Capt. Vikram Rathore',qualification:'PILOT',  assignedFlight:'',       assignedTrain:'',      dutyStart:'2026-12-01T08:00:00Z', dutyEnd:'2026-12-01T20:00:00Z', dutyHoursUsed:0.0,  availability:'STANDBY',    baseLocation:'BOM' },
  { crewId:'CR007', name:'FO Kavya Deshmukh',  qualification:'PILOT',   assignedFlight:'',       assignedTrain:'',      dutyStart:'2026-12-01T08:00:00Z', dutyEnd:'2026-12-01T20:00:00Z', dutyHoursUsed:1.0,  availability:'STANDBY',    baseLocation:'BOM' },
  { crewId:'CR008', name:'Neha Kapoor',        qualification:'CABIN',   assignedFlight:'',       assignedTrain:'',      dutyStart:'2026-12-01T08:00:00Z', dutyEnd:'2026-12-01T20:00:00Z', dutyHoursUsed:0.5,  availability:'STANDBY',    baseLocation:'BOM' },
  { crewId:'CR009', name:'Capt. Leela Devi',   qualification:'PILOT',   assignedFlight:'',       assignedTrain:'',      dutyStart:'2026-12-01T09:00:00Z', dutyEnd:'2026-12-01T21:00:00Z', dutyHoursUsed:0.0,  availability:'STANDBY',    baseLocation:'DEL' },
  { crewId:'CR010', name:'Loco Pilot R. Patil',qualification:'DRIVER',  assignedFlight:'',       assignedTrain:'12123', dutyStart:'2026-12-01T05:30:00Z', dutyEnd:'2026-12-01T15:30:00Z', dutyHoursUsed:9.6,  availability:'LIMIT_RISK', baseLocation:'PUNE' },
  { crewId:'CR011', name:'Loco Pilot S. Mane', qualification:'DRIVER',  assignedFlight:'',       assignedTrain:'',      dutyStart:'2026-12-01T09:00:00Z', dutyEnd:'2026-12-01T21:00:00Z', dutyHoursUsed:0.0,  availability:'STANDBY',    baseLocation:'PUNE' },
  { crewId:'CR012', name:'Guard A. Kulkarni',  qualification:'CONDUCTOR',assignedFlight:'',      assignedTrain:'',      dutyStart:'2026-12-01T09:00:00Z', dutyEnd:'2026-12-01T21:00:00Z', dutyHoursUsed:0.0,  availability:'STANDBY',    baseLocation:'CSMT' },
];

// 5. PASSENGERS + BOOKINGS (with seats, phones, tiers, specialNeeds, connections, flight + train bookings)
// Note: downstream connecting legs listed FIRST so connectingPnr links cleanly in one pass!
const passengers = [
  { bookingId:'PNR-CONN-902', passengerId:'PAX001', fullName:'Arjun Sharma',    email:'arjun.sharma@example.com',  phone:'+91-9876543210', flightNumber:'UK-902', trainNumber:'',      seatNumber:'4A',  seatClass:'BUSINESS',  priority:'VIP',      specialNeeds:'',           bookingStatus:'CONFIRMED', connectingPnr:'' },
  { bookingId:'PNR-UK901-01', passengerId:'PAX001', fullName:'Arjun Sharma',    email:'arjun.sharma@example.com',  phone:'+91-9876543210', flightNumber:'UK-901', trainNumber:'',      seatNumber:'1A',  seatClass:'FIRST',     priority:'VIP',      specialNeeds:'',           bookingStatus:'AT_RISK',   connectingPnr:'PNR-CONN-902' },
  { bookingId:'PNR-UK901-02', passengerId:'PAX002', fullName:'Priya Patel',     email:'priya.patel@example.com',   phone:'+91-9876543211', flightNumber:'UK-901', trainNumber:'',      seatNumber:'12B', seatClass:'ECONOMY',   priority:'GOLD',     specialNeeds:'PRM',        bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-UK905-01', passengerId:'PAX003', fullName:'Rahul Mehta',     email:'rahul.mehta@example.com',   phone:'+91-9876543212', flightNumber:'UK-905', trainNumber:'',      seatNumber:'2A',  seatClass:'BUSINESS',  priority:'VIP',      specialNeeds:'',           bookingStatus:'DISRUPTED', connectingPnr:'' },
  { bookingId:'PNR-UK905-02', passengerId:'PAX004', fullName:'Sunita Reddy',    email:'sunita.reddy@example.com',  phone:'+91-9876543213', flightNumber:'UK-905', trainNumber:'',      seatNumber:'15C', seatClass:'ECONOMY',   priority:'STANDARD', specialNeeds:'Medical',    bookingStatus:'DISRUPTED', connectingPnr:'' },
  { bookingId:'PNR-AI202-01', passengerId:'PAX005', fullName:'Vikram Singh',    email:'vikram.singh@example.com',  phone:'+91-9876543214', flightNumber:'AI-202', trainNumber:'',      seatNumber:'18D', seatClass:'ECONOMY',   priority:'GOLD',     specialNeeds:'',           bookingStatus:'CONFIRMED', connectingPnr:'' },
  { bookingId:'PNR-AI101-01', passengerId:'PAX005', fullName:'Vikram Singh',    email:'vikram.singh@example.com',  phone:'+91-9876543214', flightNumber:'AI-101', trainNumber:'',      seatNumber:'3A',  seatClass:'BUSINESS',  priority:'GOLD',     specialNeeds:'',           bookingStatus:'AT_RISK',   connectingPnr:'PNR-AI202-01' },
  { bookingId:'PNR-AI101-02', passengerId:'PAX006', fullName:'Ananya Krishnan', email:'ananya.k@example.com',      phone:'+91-9876543215', flightNumber:'AI-101', trainNumber:'',      seatNumber:'20A', seatClass:'ECONOMY',   priority:'SILVER',   specialNeeds:'Infant',     bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-6E401-01', passengerId:'PAX007', fullName:'Deepak Nair',     email:'deepak.nair@example.com',   phone:'+91-9876543216', flightNumber:'6E-401', trainNumber:'',      seatNumber:'8A',  seatClass:'ECONOMY',   priority:'STANDARD', specialNeeds:'',           bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-6E401-02', passengerId:'PAX008', fullName:'Meera Iyer',      email:'meera.iyer@example.com',    phone:'+91-9876543217', flightNumber:'6E-401', trainNumber:'',      seatNumber:'8B',  seatClass:'ECONOMY',   priority:'GOLD',     specialNeeds:'',           bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-UK903-01', passengerId:'PAX009', fullName:'Suresh Kumar',    email:'suresh.kumar@example.com',  phone:'+91-9876543218', flightNumber:'UK-903', trainNumber:'',      seatNumber:'10A', seatClass:'ECONOMY',   priority:'STANDARD', specialNeeds:'',           bookingStatus:'CONFIRMED', connectingPnr:'' },
  { bookingId:'PNR-12123-01', passengerId:'PAX010', fullName:'Kavitha Rao',     email:'kavitha.rao@example.com',   phone:'+91-9876543219', flightNumber:'',       trainNumber:'12123', seatNumber:'EC-12',seatClass:'EXECUTIVE',priority:'GOLD',     specialNeeds:'',           bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-12123-02', passengerId:'PAX011', fullName:'Amit Joshi',      email:'amit.joshi@example.com',    phone:'+91-9876543220', flightNumber:'',       trainNumber:'12123', seatNumber:'C4-22',seatClass:'CHAIR_CAR',priority:'STANDARD', specialNeeds:'PRM',        bookingStatus:'AT_RISK',   connectingPnr:'' },
  { bookingId:'PNR-12124-01', passengerId:'PAX012', fullName:'Pooja Desai',     email:'pooja.desai@example.com',   phone:'+91-9876543221', flightNumber:'',       trainNumber:'12124', seatNumber:'C2-10',seatClass:'CHAIR_CAR',priority:'SILVER',   specialNeeds:'',           bookingStatus:'CONFIRMED', connectingPnr:'' },
];

// 6. DISRUPTIONS (auto-triggers Impact Analysis + all 6 AI Agents + Recovery Plan in PENDING_APPROVAL!)
const disruptions = [
  {
    code: 'USR-BOM-01',
    title: 'Primary Runway 27R Surface Fault & Storm Cell – BOM',
    location: 'BOM',
    category: 'INFRASTRUCTURE',
    severity: 'CRITICAL',
    expectedDurationMin: 150,
    scenarioType: 'RUNWAY_CLOSURE',
    rootAssetCode: 'RWY-BOM-27R',
    description: 'Runway 27R closed for emergency inspection during peak bank, impacting BOM departures and connecting passengers.',
  },
  {
    code: 'USR-PUNE-02',
    title: 'Automated Block Signal Failure – PUNE Corridor',
    location: 'PUNE',
    category: 'INFRASTRUCTURE',
    severity: 'HIGH',
    expectedDurationMin: 90,
    scenarioType: 'RAILWAY_SIGNAL_FAILURE',
    rootAssetCode: 'SIG-PUNE-01',
    description: 'Block signal SIG-PUNE-01 fault causing cascading delays on Mumbai–Pune intercity rail services.',
  },
];

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assets),      'ASSETS');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flights),     'FLIGHTS');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(railway),     'RAILWAY');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(crew),        'CREW');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(passengers),  'PASSENGERS');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(disruptions), 'DISRUPTIONS');

const outFile = path.join(outDir, 'RESQ-AI-Demo-Data.xlsx');
XLSX.writeFile(wb, outFile);
console.log(`Created: ${outFile}`);
console.log('Sheets: ASSETS (20), FLIGHTS (10), RAILWAY (5), CREW (12), PASSENGERS/BOOKINGS (14), DISRUPTIONS (2)');
