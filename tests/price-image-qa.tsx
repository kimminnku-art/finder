import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PriceImageImport} from '../src/components/PriceImageImport';
import type {Price} from '../src/core/types';
import '../src/style.css';
function QA(){const [rows,setRows]=useState<Price[]>([]);return <main className="page"><h1>가격표 이미지 인식 검수</h1><PriceImageImport rows={rows} sourceUrl="" onApply={change=>{const before=rows;setRows(change.rows);return()=>setRows(before);}}/><h2>반영한 사이즈와 구매가</h2><table><tbody>{rows.map(r=><tr key={r.size}><td>{r.size}</td><td>{r.amount?.toLocaleString()}원</td></tr>)}</tbody></table></main>;}createRoot(document.getElementById('root')!).render(<QA/>);
