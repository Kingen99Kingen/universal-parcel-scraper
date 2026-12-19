import { PAGE_ROUTE } from '../carriers/bring-posten/page.js';

/** Route data as Bring's tracking page streams it: values flattened, objects naming their keys and members by index. */
export const bringPageStream = (route: Record<string, unknown>): string => {
  const values: unknown[] = [];
  const add = (value: unknown): number => {
    if (value === null) return -5;
    if (value === undefined) return -7;
    const index = values.push(undefined) - 1;
    values[index] = Array.isArray(value) ? value.map(add) : typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, member]) => [`_${add(key)}`, add(member)])) : value;
    return index;
  };
  add({ [PAGE_ROUTE]: route });
  // A deferred value the loader resolves later, on a line of its own.
  return `${JSON.stringify(values)}\nP1:[{"_2":3},"faq",[]]\n`;
};

/** The page's stream for one consignment, as the former JSON route's reply (`consignmentWithDomainAsync`) holds it. */
export const bringConsignmentPage = (number: string, reply: { consignmentWithDomainAsync: unknown }): string =>
  bringPageStream({ data: { _type: 'SINGLE_CONSIGNMENT', trackingNumber: number, consignment: reply.consignmentWithDomainAsync } });
