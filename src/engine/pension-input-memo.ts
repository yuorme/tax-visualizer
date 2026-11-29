import type { Federal, Province } from "../data/schema.ts";
import type { employeeRetirementPayrollOf, payrollDetailsOf } from "./payroll.ts";
import type { publicPensionReceipts } from "./public-pensions.ts";
import type { Person } from "./types.ts";

interface PersonMemo {
  retirement?: ReturnType<typeof employeeRetirementPayrollOf>;
  payroll?: ReturnType<typeof payrollDetailsOf>;
  receipts?: ReturnType<typeof publicPensionReceipts>;
  seniorInputsValid?: true;
}

interface SearchMemo {
  federal: Federal;
  province: Province;
  people: WeakMap<Person, PersonMemo>;
}

let search: SearchMemo | undefined;

/** Tax calls in one synchronous search share the unchanged person inputs. Outside it, callers can edit and
 * reuse their inputs as before. The federal and province identities also exclude any rule overrides. */
export function withPensionInputMemo<T>(federal: Federal, province: Province, evaluate: () => T): T {
  const previous = search;
  search = { federal, province, people: new WeakMap() };
  try {
    return evaluate();
  } finally {
    search = previous;
  }
}

export function pensionInputMemo(federal: Federal, person: Person, province?: Province | null): PersonMemo | undefined {
  if (!search || search.federal !== federal || (province !== undefined && search.province !== province)) return;
  let memo = search.people.get(person);
  if (!memo) {
    memo = {};
    search.people.set(person, memo);
  }
  return memo;
}

/** An election changes fiscal income and credits only. Its person can reuse the original's payroll and receipts. */
export function inheritPensionInputMemo(federal: Federal, original: Person, elected: Person) {
  const memo = pensionInputMemo(federal, original);
  if (memo) search?.people.set(elected, memo);
}
