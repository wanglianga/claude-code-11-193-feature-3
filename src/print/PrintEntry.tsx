import { createRoot } from 'react-dom/client';
import PrintManifest from '../components/PrintManifest';

// 独立 /print/ 入口：与座席台内的“入口打印清单”视图共用同一个组件与领域核心，
// 对应复现附件中的 print/ 页面路径与 #gate/#all/#revision/#one/#history/#status/#papers 契约。
createRoot(document.getElementById('print-root')!).render(<PrintManifest standalone />);
