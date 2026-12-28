import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { assumedAnswer } from "../../../src/us/ui/topics/cards.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const year = productionYear(2026);
const income = "householdIncomeLine13";
const city = "supplementalCityResident";
const mo = "Missouri property credit income adjustments";
const mt = "Montana Schedule 2EC refund history";
type State = UsScenario["home"];

function household(home: State, age: number, wages: number, bill?: number) {
  const s = defaultUsScenario();
  s.home = home;
  Object.assign(s.filingUnit.adults[0], {age, grossAnnualWages:wages, annualHealthPremium:0});
  if(bill === undefined) {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 1137;
  } else if(home === "US-FL") s.paComparisonPropertyBill = bill;
  else s.homeOverrides = {year:s.year,home,annualPropertyBill:bill,propertyReliefAlreadyIncluded:true};
  return s;
}
function read(s:UsScenario,state: State = s.home) {
  const saved=usScenarioHash(s);
  const destination = state === s.home ? undefined : state;
  const result = wageComparison({scenario:s,destination},year,[]);
  assert.equal(usScenarioHash(s),saved);
  const r=destination ? result.destination : result.home;
  assert.equal(r.status,"available");
  assert.equal(r.tax.status,"complete");
  const find=(key:string)=> {
    const matches=r.assumedAnswers.filter(a=>(a.control||a.label)===key);
    assert.ok(matches.length<=1,key);
    return matches[0];
  };
  return {find,total:r.tax.netYearlyTax.toFixed(2)};
}

for(const home of ["US-PA","US-FL"] as const) {
  const here=home==="US-PA";
  test(`PA from ${home} · line 13 entry and removal after a widow or disability claim`,()=>{
    const s=household(home,60,0,3000);
    s.filingUnit.adults[0].annualQualifyingPension=52000;
    for(const disabled of [false,true]){
      const claim=s.pa1000={widowedDuringYear:!disabled, permanentlyDisabledUnableToWork:disabled, supplementalCityResident:false, qualifyingPropertyTaxPaid:3000} as NonNullable<UsScenario["pa1000"]>;
      const pa=()=>read(s,"US-PA");
      const full=here?"7996.89":"8202.69";
      assert.equal(pa().total,full);
      assert.ok(pa().find(income));
      claim.householdIncomeLine13=50081;
      assert.equal(pa().total,full);
      assert.ok(!pa().find(income));
      claim.householdIncomeLine13=50080;
      assert.equal(pa().total,here?"7616.89":"7822.69");
      delete claim.householdIncomeLine13;
      assert.ok(pa().find(income));
    }
  });
  test(`PA from ${home} · the whole bill can hide the city supplement`,()=>{
    for(const age of [18,40,50,60]){
      const s=household(home,age,0,5000);
      s.pa1000={householdIncomeLine13:30000, widowedDuringYear:age>=50, permanentlyDisabledUnableToWork:age<50};
      const pa=()=>read(s,"US-PA");
      assert.equal(pa().find(city)?.effective,"No");
      s.pa1000.qualifyingPropertyTaxPaid=3000;
      assert.equal(pa().total,here?"5263.31":"5410.99");
      s.pa1000.supplementalCityResident=true;
      assert.equal(pa().total,here?"5073.31":"5220.99");
      delete s.pa1000.qualifyingPropertyTaxPaid;
      assert.ok(!pa().find(city));
      delete s.pa1000.supplementalCityResident;
      assert.ok(pa().find(city));
    }
  });
  test(`PA from ${home} · a blank disability or widow answer can qualify`,()=>{
    for(const age of [40,50]){
      const s=household(home,age,0,3000);
      const key=age===40?"permanentlyDisabledUnableToWork":"widowedDuringYear";
      s.pa1000={householdIncomeLine13:30000,qualifyingPropertyTaxPaid:3000,widowedDuringYear:false,permanentlyDisabledUnableToWork:false};
      const pa=()=>read(s,"US-PA");
      assert.ok(!pa().find(city));
      delete s.pa1000[key];
      assert.ok(pa().find(city));
      s.pa1000[key]=true;
      s.pa1000.supplementalCityResident=false;
      assert.equal(pa().total,here?"3263.31":"3410.99");
      s.pa1000.supplementalCityResident=true;
      assert.equal(pa().total,here?"3073.31":"3220.99");
    }
  });
}

test("PA · either spouse, both amounts blank, a one-cent supplement and explicit zeros",()=>{
  const s=household("US-PA",40,0,5000);
  const u=s.filingUnit;
  u.filingStatus="married-filing-jointly";
  u.adults.push({...u.adults[0],id:"adult-2",age:45});
  for(let i=0;i<2;i++){
    s.pa1000={widowedDuringYear:false};
    assert.ok(read(s).find(city));
    assert.ok(read(s).find(income));
    s.pa1000.householdIncomeLine13=33390;
    s.pa1000.qualifyingPropertyTaxPaid=380.01;
    assert.ok(read(s).find(city));
    s.pa1000.qualifyingPropertyTaxPaid=380;
    assert.ok(!read(s).find(city));
    s.pa1000.qualifyingPropertyTaxPaid=0;
    delete s.pa1000.householdIncomeLine13;
    assert.ok(!read(s).find(income));
    u.adults.reverse();
  }
});
test("PA · city cap, line 14 zero, legacy entries and renter eligibility",()=>{
  const s=household("US-PA",71,52000,3000);
  assert.ok(s.homeOverrides);
  const claim=s.homeOverrides.pa1000={householdIncomeLine13:33391,qualifyingPropertyTaxPaid:3000};
  assert.equal(read(s).total,"13100.09");
  assert.ok(!read(s).find(city));
  claim.householdIncomeLine13=33390;
  assert.ok(read(s).find(city));
  claim.qualifyingPropertyTaxPaid=0;
  assert.ok(!read(s).find(city));
  const renter=household("US-PA",50,52000);
  renter.pa1000={permanentlyDisabledUnableToWork:false};
  assert.ok(read(renter).find(income));
  assert.ok(!read(renter).find(city));
  renter.pa1000.landlordPaidTaxOrPilt=false;
  assert.ok(!read(renter).find(income));
});

function award(s: UsScenario){
  const state=s.home;
  const data={...year,jurisdictions:year.jurisdictions.filter(j=>j.jurisdiction===state)};
  const [r]=calculateHousehold(s,data,{typicalSeniorHomes:[state]}).results;
  assert.equal(r.incomeTax.status,"complete");
  const id=state==="US-MO"?"mo-property-relief-deferred":"mt-elderly-homeowner-renter-credit";
  return r.incomeTax.value.stateTaxes.reduce((sum,t)=>sum+t.returnLines[`credit:${id}:applied`],0);
}
for(const [state,key,wages,expected] of [["US-MO",mo,32000,901],["US-MT",mt,20000,1150]] as const){
  test(`${state} · personal bill without example, no editor control`,()=>{
    const s=household(state,71,wages,4000);
    s.household.homeValue=25000;
    assert.equal(award(s),expected);
    const result=read(s);
    const note=result.find(key)??(state==="US-MT" && result.find("Montana refundable credit receipts"));
    assert.ok(note);
    assert.equal(assumedAnswer(note,state,false,state).where,"nowhere");
    assert.ok(s.homeOverrides);
    s.homeOverrides.annualPropertyBill=0;
    assert.ok(!read(s).find(key));
  });
  test(`${state} · first dollar of credit, six months, either column`,()=>{
    const s=household(state,71,28000);
    s.household.qualifyingRentMonths=6;
    s.filingUnit.adults[0].traditional401kAnnual=0;
    const first=state==="US-MO"?418:857;
    for(const rent of [0,200,first-1,first]){
      s.household.monthlyQualifyingRent=rent;
      assert.equal(award(s),rent===first?(state==="US-MO"?25:1):0);
      for(const home of [state,"US-FL"] as const)
        assert.equal(!!read({...s,home},state).find(key),rent===first);
    }
    s.household.monthlyQualifyingRent=1137;
    if(state==="US-MT"){
      s.household.qualifyingRentMonths=5;
      assert.equal(award(s),0);
      assert.ok(!read(s).find(mt));
      s.household.qualifyingRentMonths=6;
      assert.equal(award(s),253);
    }
  });
}
test("MO · eligibility from a saved home or a blank and a launch survivor claim",()=>{
  const s=household("US-MO",60,0);
  s.filingUnit.adults[0].socialSecurityBenefits={gross:12000,taxable:0,nontaxable:12000};
  assert.ok(read(s).find(mo));
  assert.ok(read({...s,home:"US-FL"},"US-MO").find(mo));
  s.homeOverrides={year:s.year,home:s.home,moPtcEligible:false};
  assert.ok(!read(s).find(mo));
  s.homeOverrides.moPtcEligible=true;
  assert.equal(read(s).total,"-232.79");
  assert.equal(award(s),1055);
  delete s.homeOverrides;
  s.seniorResidence="launch-2026";
  assert.equal(read(s).total,"822.21");
  assert.ok(read(s).find(mo));
  assert.ok(read({...s,home:"US-FL"},"US-MO").find(mo));
});
