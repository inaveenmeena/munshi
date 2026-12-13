import { ConfirmSheet } from './sheets/controls.jsx';
import { TouchSheet } from './sheets/TouchSheet.jsx';
import { EntryForm } from './sheets/EntryForm.jsx';
import { TxnSheet } from './sheets/TxnSheet.jsx';
import { ProductSheet } from './sheets/ProductSheet.jsx';
import { NewCustomer, SupplierEditSheet, CustomerEditSheet } from './sheets/People.jsx';
import { OrderToSheet } from './sheets/OrderToSheet.jsx';
import { SupplierMoneySheet } from './sheets/SupplierMoneySheet.jsx';
import { WaNumberSheet, OtherPhoneSheet } from './sheets/Sharing.jsx';
import { DemoSheet } from './sheets/DemoSheet.jsx';

export function Sheets({ app, sheet }) {
  const close = app.closeSheet;
  const map = { confirm: ConfirmSheet, entry: EntryForm, touch: TouchSheet, txn: TxnSheet, product: ProductSheet, newCustomer: NewCustomer, orderTo: OrderToSheet, waNumber: WaNumberSheet, supplierEdit: SupplierEditSheet, customerEdit: CustomerEditSheet, supplierMoney: SupplierMoneySheet, otherPhone: OtherPhoneSheet, demo: DemoSheet };
  const C = map[sheet.kind];
  return C ? <C app={app} payload={sheet.payload} close={close} /> : null;
}
