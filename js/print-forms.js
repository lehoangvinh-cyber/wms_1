(function(K){
  'use strict';
  const C=K.core,U=K.ui,S=K.store,E=U.escape,N=U.num,A=U.action;
  const POLICY='Lưu ý: Trường hợp nhân viên chưa làm việc đủ 01 năm kể từ ngày nhận đồng phục, chi phí đồng phục (90.000 đồng/áo) sẽ được khấu trừ theo quy định của công ty.';
  let editing=null;
  const title=kind=>kind==='staff'?'Phiếu xuất Nhân viên (A4)':'Phiếu xuất Học sinh (A4)';
  function company(kind,db){const value=C.settings(db).organization;return value===C.DEFAULT_SETTINGS.organization?(kind==='staff'?'Công Ty Cổ Phần Vision Education':'CTY CP VISION EDUCATION'):value;}
  function classify(line){const name=C.fold(line.name);return /^NV-TR-/.test(line.sku)||name.includes('trang')?'white':/^NV-X-/.test(line.sku)||name.includes('xanh')?'blue':'';}
  function fromDocument(doc,kind){
    const db=S.get(),meta=doc.printForm||{};
    kind=kind||meta.template||(doc.lines.every(l=>(l.category||(db.products.find(p=>p.sku===l.sku)||{}).category)==='Đồng phục Nhân viên')?'staff':'student');
    const config=C.settings(db),moves=new Map(db.movements.map(m=>[m.id,m]));
    return {kind,documentId:doc.id,company:meta.company||company(kind,db),branch:U.branchName(db,doc.branchId),date:doc.date,deliverer:doc.deliverer||'',receiver:doc.receiver||'',keeper:meta.keeper==null?(doc.deliverer||config.defaultDeliverer):meta.keeper,cancelled:doc.status==='cancelled',
      rows:doc.lines.map((l,i)=>{const color=(meta.colors||{})[l.movementId]||classify(l);return{id:l.movementId,sku:l.sku,name:l.name,code:l.sku,unit:l.unit,size:l.size,qty:l.qty,person:doc.receiver||'',role:(meta.roles||{})[l.movementId]||'',note:(meta.notes||{})[l.movementId]||(i===0?doc.note||'':''),color,blue:color==='blue'?l.qty:0,white:color==='white'?l.qty:0,cancelled:(moves.get(l.movementId)||{}).status==='cancelled'};})};
  }
  const blankRow=()=>({id:C.uid('ROW'),person:'',role:'',blue:'',white:'',size:'',note:'',name:'',code:'',unit:'',qty:''});
  function blank(kind){const db=S.get(),saved=db.drafts['print-'+kind];if(saved&&saved.kind===kind&&Array.isArray(saved.rows)&&saved.rows.length<=200)return C.copy({...saved,documentId:'',cancelled:false});const cfg=C.settings(db);return{kind,documentId:'',company:company(kind,db),branch:'',date:C.date(),deliverer:cfg.defaultDeliverer,receiver:cfg.defaultReceiver,keeper:cfg.defaultDeliverer,rows:[blankRow(),blankRow()]};}
  const cell=value=>E(value==null?'':value);
  function extraHeader(){const x=C.settings(S.get());const parts=[x.warehouse!==C.DEFAULT_SETTINGS.warehouse?x.warehouse:'',x.address,x.phone?'Điện thoại: '+x.phone:''].filter(Boolean);return parts.length?'<div class="legacy-company-extra">'+parts.map(E).join(' · ')+'</div>':'';}
  function render(data){
    const rows=data.rows,warning=data.cancelled?'<div class="print-watermark">CHỨNG TỪ ĐÃ HỦY</div>':'';
    if(data.kind==='staff'){
      const total=key=>rows.filter(r=>!r.cancelled).reduce((s,r)=>s+(Number(r[key])||0),0);
      const body=rows.map((r,i)=>'<tr'+(r.cancelled?' class="legacy-cancelled"':'')+'><td>'+String(i+1)+'</td><td class="legacy-left">'+cell(r.person)+'</td><td>'+cell(r.role)+'</td><td>'+cell(r.blue||'')+'</td><td>'+cell(r.white||'')+'</td><td>'+cell(r.size)+'</td><td></td><td class="legacy-left">'+cell((r.cancelled?'ĐÃ HỦY · ':'')+(r.note||''))+(!r.color&&data.documentId?'<br>Chưa phân loại: '+cell(r.name)+' (SL '+N(r.qty)+')':'')+'</td></tr>').join('');
      return '<article class="print-preview legacy-sheet legacy-staff" data-print-template="staff">'+warning+'<div class="legacy-company">'+cell(data.company)+'</div>'+extraHeader()+'<div class="legacy-staff-title"><h1>PHIẾU XUẤT KHO ĐỒNG PHỤC NHÂN VIÊN</h1></div><div class="legacy-staff-branch">CƠ SỞ : '+cell(data.branch)+'</div><div class="legacy-staff-date">Ngày xuất: '+U.fmt(data.date)+'</div><table class="legacy-table legacy-staff-table"><colgroup><col style="width:6%"><col style="width:22%"><col style="width:13%"><col style="width:12%"><col style="width:12%"><col style="width:8%"><col style="width:11%"><col style="width:16%"></colgroup><thead><tr><th rowspan="2">STT</th><th rowspan="2">Họ tên người nhận</th><th rowspan="2">Chức vụ</th><th>Áo thun xanh</th><th>Áo thun trắng</th><th rowspan="2">Size</th><th rowspan="2">Ký nhận</th><th rowspan="2">Ghi chú</th></tr><tr><th>SL</th><th>SL</th></tr></thead><tbody>'+body+'</tbody><tfoot><tr><td colspan="3" class="legacy-total">Tổng</td><td class="legacy-total">'+N(total('blue'))+'</td><td class="legacy-total">'+N(total('white'))+'</td><td colspan="3"></td></tr></tfoot></table><div class="legacy-signatures legacy-signatures-staff"><div><strong>Ban Giám hiệu</strong><em>( Ký, ghi rõ họ tên )</em></div><div><strong>Thủ kho</strong><em>( Ký, ghi rõ họ tên )</em><span class="legacy-signed-name">'+cell(data.keeper)+'</span></div><div><strong>Phòng nhân sự xác nhận</strong><em>( Ký, ghi rõ họ tên )</em></div><div><strong>Phòng kế toán xác nhận</strong><em>( Ký , ghi rõ họ tên )</em></div></div><div class="legacy-policy-wrap"><div class="legacy-policy">'+POLICY+'</div></div></article>';
    }
    const [year,month,day]=C.validDate(data.date)?data.date.split('-'):['......','...','...'];
    const body=rows.map((r,i)=>'<tr'+(r.cancelled?' class="legacy-cancelled"':'')+'><td>'+String(i+1)+'</td><td class="legacy-left">'+cell(r.name)+'</td><td>'+cell(r.code)+'</td><td>'+cell(r.unit)+'</td><td>'+cell(r.qty)+'</td><td class="legacy-left">'+cell((r.cancelled?'ĐÃ HỦY · ':'')+(r.note||''))+'</td></tr>').join('');
    const total=rows.filter(r=>!r.cancelled).reduce((s,r)=>s+(Number(r.qty)||0),0);
    return '<article class="print-preview legacy-sheet legacy-student" data-print-template="student">'+warning+'<div class="legacy-student-top"><span>Đơn vị / <i>Company name</i> : <strong>'+cell(data.company)+'</strong></span><strong>'+cell(data.branch)+'</strong></div>'+extraHeader()+'<h1>PHIẾU XUẤT KHO / <i>STOCK TRANSFER</i></h1><div class="legacy-student-date">Ngày ...'+cell(day)+'... tháng ...'+cell(month)+'... năm '+cell(year)+'......</div><div class="legacy-people"><div><span>Họ tên người chuyển hàng/ Deliverer ( Bộ Phận ) :</span><span class="legacy-dots">'+cell(data.deliverer)+'</span></div><div><span>Họ tên người nhận hàng / Receiver ( Bộ Phận ):</span><span class="legacy-dots">'+cell(data.receiver)+'</span></div></div><table class="legacy-table legacy-student-table"><colgroup><col style="width:6%"><col style="width:39%"><col style="width:18%"><col style="width:8%"><col style="width:13%"><col style="width:16%"></colgroup><thead><tr><th>STT<br><i>No.</i></th><th>Tên hàng ( theo Phần mềm )</th><th><i>Code hàng<br>(theo Phần mềm)</i></th><th>ĐVT</th><th>Số lượng xuất</th><th>Ghi chú</th></tr><tr><td>A</td><td>B</td><td>C</td><td>D</td><td>2</td><td>3</td></tr></thead><tbody>'+body+'</tbody><tfoot><tr><td colspan="2"><strong>Tổng cộng / </strong><i>Total amount</i></td><td>X</td><td>X</td><td><strong>'+N(total)+'</strong></td><td>X</td></tr></tfoot></table><div class="legacy-signatures legacy-signatures-student"><div><strong>Người lập phiếu</strong><span>(Ký, họ tên)</span><span class="legacy-signed-name">'+cell(data.deliverer)+'</span></div><div><strong>Người nhận hàng</strong><span>(Ký, họ tên)</span></div></div></article>';
  }
  function assertPrintable(data){if(data.kind==='staff'&&data.documentId)C.fail(data.rows.every(r=>r.cancelled||['blue','white'].includes(r.color)),'Có hàng chưa phân loại áo xanh/áo trắng. Mở Chỉnh mẫu in để chọn đúng loại áo, hoặc dùng mẫu học sinh để hiển thị đầy đủ tên hàng.');}
  function validateDraft(data){
    C.fail(['staff','student'].includes(data.kind)&&C.validDate(data.date)&&Array.isArray(data.rows)&&data.rows.length>0&&data.rows.length<=200,'Mẫu phiếu in không hợp lệ.');
    ['company','branch','deliverer','receiver','keeper'].forEach(key=>C.fail(typeof data[key]==='string'&&data[key].length<=300,'Thông tin phiếu in quá dài hoặc không hợp lệ.'));
    data.rows.forEach(r=>{C.fail(r&&typeof r==='object','Dòng phiếu in không hợp lệ.');['person','role','size','note','name','code','unit'].forEach(key=>C.fail(typeof r[key]==='string'&&r[key].length<=500,'Nội dung dòng in không hợp lệ.'));(data.kind==='staff'?['blue','white']:['qty']).forEach(key=>{if(r[key]!=='')C.integer(r[key],'Số lượng in',0);});});return data;
  }
  function input(name,value,attrs){return '<input name="'+name+'" value="'+E(value||'')+'" '+(attrs||'type="text" maxlength="300"')+'>';}
  const field=(label,html)=>'<label class="field"><span>'+E(label)+'</span>'+html+'</label>';
  function collect(form){
    const raw=Object.fromEntries(new FormData(form)),next=C.copy(editing);
    ['company','branch','date','deliverer','receiver','keeper'].forEach(key=>{if(raw[key]!=null)next[key]=raw[key];});
    next.rows.forEach((row,i)=>{const keys=next.documentId?['role','note','color']:['person','role','blue','white','size','note','name','code','unit','qty'];keys.forEach(key=>{const name='r'+i+'-'+key;if(raw[name]!=null)row[key]=raw[name];});if(next.documentId){row.person=next.receiver;row.blue=row.color==='blue'?row.qty:0;row.white=row.color==='white'?row.qty:0;}});
    return next;
  }
  function showEditor(){
    const d=editing,linked=!!d.documentId,staff=d.kind==='staff',readonly=linked?' readonly':'';
    let fields=field('Đơn vị / Công ty',input('company',d.company))+field('Cơ sở',input('branch',d.branch,'maxlength="300"'+readonly))+field('Ngày xuất',input('date',d.date,'type="date" required'+readonly));
    if(linked) fields=field('Mẫu phiếu xuất','<select name="template" data-change="print-template">'+U.option('staff','Phiếu xuất Nhân viên (A4)',d.kind)+U.option('student','Phiếu xuất Học sinh (A4)',d.kind)+'</select>')+fields;
    fields+=staff?field('Thủ kho',input('keeper',d.keeper)):field('Người chuyển / Người lập phiếu',input('deliverer',d.deliverer));
    if(!staff||linked)fields+=field('Người nhận',input('receiver',d.receiver));
    let header=staff?'<th>Họ tên người nhận</th><th>Chức vụ</th><th>Áo xanh</th><th>Áo trắng</th><th>Size</th><th>Ghi chú</th>':'<th>Tên hàng</th><th>Code hàng</th><th>ĐVT</th><th>Số lượng xuất</th><th>Ghi chú</th>';
    const body=d.rows.map((r,i)=>{
      const key='r'+i+'-',text=(name,value,attr)=>input(key+name,value,attr);
      let cells;
      if(staff&&linked)cells='<td>'+E(d.receiver||'Chưa nhập người nhận')+'<div class="cell-sub">'+E(r.name)+' · '+E(r.sku)+'</div></td><td>'+text('role',r.role)+'</td><td colspan="2"><select name="'+key+'color">'+U.option('','— Chọn loại áo —',r.color)+U.option('blue','Áo xanh · SL '+r.qty,r.color)+U.option('white','Áo trắng · SL '+r.qty,r.color)+'</select></td><td>'+E(r.size)+'</td><td>'+text('note',r.note,'maxlength="500"')+'</td>';
      else if(staff)cells=['person','role','blue','white','size','note'].map(name=>'<td>'+text(name,r[name],['blue','white'].includes(name)?'type="number" min="0" step="1"':'maxlength="500"')+'</td>').join('');
      else cells=['name','code','unit','qty','note'].map(name=>'<td>'+text(name,r[name],name==='qty'?'type="number" min="0" step="1"'+readonly:'maxlength="500"'+(linked&&name!=='note'?' readonly':''))+'</td>').join('');
      return '<tr><td>'+(i+1)+'</td>'+cells+(!linked?'<td>'+A('remove-print-row','Xóa',String(i),'small danger')+'</td>':'')+'</tr>';
    }).join('');
    U.modal(title(d.kind),'<form data-form="legacy-print"><div class="form-body"><div class="form-error" id="form-error" role="alert"></div><div class="note">'+(linked?'Đang dùng số lượng và SKU từ phiếu xuất đã lưu. Các thay đổi ở đây chỉ cập nhật thông tin trên mẫu in.':'Biểu mẫu điền/in theo mẫu cũ. Lưu nháp hoặc in mẫu này không tạo phiếu xuất và không trừ tồn kho.')+'</div><div class="form-grid">'+fields+'</div><div class="table-scroll print-editor-table"><table><thead><tr><th>STT</th>'+header+(!linked?'<th>Xóa</th>':'')+'</tr></thead><tbody>'+body+'</tbody></table></div><div class="actions spaced">'+(!linked?A('add-print-row','+ Thêm dòng'):'')+A('preview-print-form','Cập nhật bản xem trước')+'</div></div><div class="form-footer">'+A('close-modal','Đóng')+'<button type="submit" class="button">'+(linked?'Lưu thông tin mẫu in':'Lưu nháp')+'</button>'+A('print-old-form','In phiếu A4','','primary')+'</div></form><div id="legacy-preview" class="legacy-preview-scroll">'+render(d)+'</div>');
    document.getElementById('modal').classList.add('wide-modal');
  }
  function open(kind,id){K.admin.require('manage');C.fail(['staff','student'].includes(kind),'Không tìm thấy mẫu in.');if(id){const doc=S.get().documents.find(d=>d.id===id&&d.type==='out');C.fail(doc,'Không tìm thấy phiếu xuất.');editing=fromDocument(doc,kind);}else editing=blank(kind);showEditor();}
  function refresh(){const form=document.querySelector('form[data-form="legacy-print"]');if(form){editing=collect(form);document.getElementById('legacy-preview').innerHTML=render(editing);}}
  function addRow(){refresh();C.fail(editing.rows.length<200,'Tối đa 200 dòng mỗi mẫu.');editing.rows.push(blankRow());showEditor();}
  function removeRow(index){refresh();C.fail(editing.rows.length>1,'Giữ ít nhất một dòng trên phiếu.');editing.rows.splice(Number(index),1);showEditor();}
  function save(form){
    K.admin.require('manage');editing=collect(form);
    if(editing.documentId){assertPrintable(editing);const data=C.copy(editing);S.transact('Cập nhật mẫu in '+data.documentId,db=>{const doc=db.documents.find(x=>x.id===data.documentId&&x.type==='out');C.fail(doc,'Không tìm thấy phiếu xuất.');doc.receiver=data.receiver;if(data.kind==='student')doc.deliverer=data.deliverer;const meta={template:data.kind,company:C.text(data.company),keeper:C.text(data.keeper),roles:{},notes:{},colors:{}};data.rows.forEach(r=>{C.fail(doc.lines.some(l=>l.movementId===r.id),'Dòng phiếu đã thay đổi.');meta.roles[r.id]=C.text(r.role);meta.notes[r.id]=C.text(r.note);if(r.color)meta.colors[r.id]=r.color;});doc.printForm=meta;});}
    else{const data=validateDraft(C.copy(editing));S.transact('Lưu nháp '+title(data.kind),db=>{db.drafts['print-'+data.kind]=data;});}
    U.toast(editing.documentId?'Đã lưu thông tin mẫu in.':'Đã lưu nháp biểu mẫu.');
  }
  function printCurrent(){K.admin.require('view:documents');refresh();if(!editing.documentId)validateDraft(editing);assertPrintable(editing);document.getElementById('print-area').innerHTML=render(editing);window.print();}
  document.addEventListener('change',event=>{if(event.target.dataset.change==='print-template'){refresh();editing.kind=event.target.value;showEditor();}});
  document.addEventListener('input',event=>{if(event.target.closest('form[data-form="legacy-print"]'))refresh();});
  document.addEventListener('change',event=>{if(event.target.closest('form[data-form="legacy-print"]')&&event.target.dataset.change!=='print-template')refresh();});
  const validate=C.validate;
  C.validate=db=>{validate(db);['staff','student'].forEach(kind=>{const data=db.drafts['print-'+kind];if(data!=null){C.fail(data.kind===kind&&!data.documentId,'Bản nháp phiếu in không hợp lệ.');validateDraft(data);}});return db;};
  K.printForms={POLICY,title,fromDocument,render,assertPrintable,validateDraft,open,refresh,addRow,removeRow,save,printCurrent};
})(globalThis.KhoBAP);
