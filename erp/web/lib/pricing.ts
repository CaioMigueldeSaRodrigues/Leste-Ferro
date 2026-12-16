import Decimal from 'decimal.js'
export interface PriceInput {cost:string|number;tax:string|number;commission:string|number;margin:string|number}
export function suggestPrice(i:PriceInput){const d=new Decimal(1).minus(i.tax).minus(i.commission).minus(i.margin);const c=new Decimal(i.cost);if(d.lte(0)||c.lt(0)||[i.tax,i.commission,i.margin].some(x=>new Decimal(x).lt(0)))throw new Error('Taxas inválidas.');return c.div(d).toDecimalPlaces(2,Decimal.ROUND_HALF_UP).toNumber()}
