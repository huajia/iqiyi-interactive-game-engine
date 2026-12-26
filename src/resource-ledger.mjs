// Integer gameplay resources. Rendering and in-flight animations never own stock.
const key = value => { if(typeof value!=='string'||!value||['__proto__','prototype','constructor'].includes(value))throw Error('Invalid resource key');return value; };
const count = value => { if(!Number.isSafeInteger(value)||value<0)throw Error('Expected nonnegative safe integer');return value; };
const entries = value => { if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected resource amounts');return Object.entries(value).map(([id,n])=>[key(id),count(n)]); };
export class ResourceLedger {
  constructor(initial={}) { this.stock=new Map(entries(initial));this.reservations=new Map(); }
  total(id) { return this.stock.get(key(id))??0; }
  available(id) { let n=this.total(id);for(const held of this.reservations.values())n-=held.get(id)??0;return n; }
  add(amounts) {
    const changes=entries(amounts).map(([id,n])=>[id,count(this.total(id)+n)]);
    for(const [id,n] of changes)this.stock.set(id,n);
  }
  #debit(id,n) {
    const remaining=this.total(id)-n;
    this.stock.set(id,remaining);
    // Use stock on the worktop first, then pull from matching feed bins.
    if(this.staged?.has(id)&&this.staged.get(id)>remaining){
      if(remaining)this.staged.set(id,remaining);else this.staged.delete(id);
    }
  }
  consume(amounts) {
    const changes=entries(amounts);if(changes.some(([id,n])=>this.available(id)<n))return false;
    for(const [id,n] of changes)this.#debit(id,n);return true;
  }
  reserve(token,amounts) {
    key(token);if(this.reservations.has(token))throw Error('Duplicate reservation');
    const changes=entries(amounts);if(changes.some(([id,n])=>this.available(id)<n))return false;
    this.reservations.set(token,new Map(changes));return true;
  }
  release(token) { return this.reservations.delete(token); }
  commit(token) {
    const held=this.reservations.get(token);if(!held)return false;
    for(const [id,n] of held)this.#debit(id,n);
    this.reservations.delete(token);return true;
  }
  snapshot() { return {schema:1,stock:Object.fromEntries(this.stock),reservations:[...this.reservations].map(([token,amounts])=>({token,amounts:Object.fromEntries(amounts)}))}; }
  restore(snapshot) {
    if(snapshot?.schema!==1||!Array.isArray(snapshot.reservations))throw Error('Invalid resource snapshot');
    const next=new ResourceLedger(snapshot.stock);
    for(const row of snapshot.reservations)if(!next.reserve(row.token,row.amounts))throw Error('Reservation exceeds stock');
    this.stock=next.stock;this.reservations=next.reservations;delete this.staged;
  }
}
