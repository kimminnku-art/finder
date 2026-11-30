import '../buyma-importer/src/popup';
import './supplier-popup';
import {SITE_ORIGIN} from '../../src/core/buyma-import';
declare const chrome:any;

document.getElementById('kream')!.addEventListener('click',()=>chrome.tabs.create({url:'https://kream.co.kr/search'}));
document.getElementById('editor')!.addEventListener('click',()=>chrome.tabs.create({url:SITE_ORIGIN+'/#image-studio'}));
