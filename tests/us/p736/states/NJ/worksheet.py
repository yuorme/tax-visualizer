# NJ/worksheet.py
"""2026 launch rows only. Consumes facts and publisher tables, never tax outputs."""
import csv
from functools import cache
from math import ceil, floor
from worksheet import FIPS, common, housing, sales_tables, source, worker_payments

def whole(x):
    return floor(x + .5)

@cache
def bands(file, width):
    result = {}
    for line in source(file+".txt").splitlines():
        fields = line.replace(",", "").split()
        if not all(f.isdigit() for f in fields) or len(fields)%width:
            continue
        for i in range(0,len(fields),width):
            low, high, *amounts = map(int,fields[i:i+width])
            if high-low == 50:
                assert result.setdefault(low, amounts) == amounts
    return result

@cache
def spending(home, receipts, size):
    tables,_ = sales_tables()
    def dollars(state):
        rate,rows = tables[state]
        return next(c[size-1] for low,c in reversed(rows) if receipts >= low)*100/rate
    if home == "NJ":
        return dollars("NJ")
    assert home == "NH"
    census = source("p4-ne-populations-2025.txt").splitlines()
    pops = {r["STATE"]:int(r["POPESTIMATE2025"]) for r in csv.DictReader(census[7:]) if r["SUMLEV"]=="040"}
    weights = {s:pops[FIPS[s]] for s in tables}
    assert len(weights)==46 and sum(weights.values())==333154013
    return sum(w*dollars(s) for s,w in weights.items())/sum(weights.values())

def resident(x, single):
    if x < 100000:
        return bands("p601-nj-tax-table",4)[x//50*50][0 if single else 1]
    assert x <= 500000
    if single:
        return .0637*x-2126.25
    return .05525*x-2775 if x<=150000 else .0637*x-4042.50

def federal(x, joint, head):
    if not x:
        return 0
    if x<3000:
        for row in source("p672-tax-table.txt").replace(",","").splitlines():
            cells=row.split()
            if len(cells)==6 and all(v.isdigit() for v in cells) and int(cells[0])<=x<int(cells[1]):
                return int(cells[2])
        raise ValueError(x)
    if 93000<=x<100000:
        assert joint
        return whole(2480+.12*(x//50*50+25-24800))
    if x<100000:
        return bands("p672-tax-table",6)[int(x//50)*50][1 if joint else 3 if head else 0]
    if joint:
        assert 100000 <= x < 512450
        if x <= 211400:
            return 2480+.12*(x-24800)+.10*max(0,x-100800)
        return 35932 + .24*(x-211400)+.08*max(0,x-403550)
    assert not head and 105700<x<512450
    if x<=201775:
        return 17966+.24*(x-105700)
    return 41024+.32*(x-201775)+.03*max(0,x-256225)

def compute(row, *, after=False, care=True, saver=True, gift=True, mortgage=True, medical=True,
            taxable=True, no_cash=False, no_benefit=False, prior_credit=None, pas=True, part_b=False,
            round_nj=False, roth_exempt=False, payroll_exempt=False, ordinary_rate=6.625, prior_stay=True,
            no_freeze=False, no_anchor=False, reduced=False, current_only=False, senior_benefit=False,
            full_award=False, premium_deductible=True, partial_rent=False, already_net=None):
    unit = row["filingUnit"]
    people, kids = unit["adults"], unit["dependents"]
    n,k = len(people),len(kids)
    head = unit["filingStatus"]=="head-of-household"
    joint, single = n==2, n==1 and not head
    old = sum(a["age"]>=65 for a in people)
    assert all(p["eligibleSsn"] for p in people+kids) and unit["eligibleForFilingStatus"]
    assert all(c["monthsInHome"]==12 and c["age"]<17 and c["relationship"]=="child" for c in kids)
    home = row.get("home","US-NJ")[3:]
    hh, over = row.get("household",{}), row.get("homeOverrides",{})
    workers = worker_payments(home,unit)
    if after:
        workers = [(g,p,0,t) for g,p,h,t in workers]
    gross = sum(w[0] for w in workers)
    wages = [g-h-t for g,p,h,t in workers]
    earned = sum(wages)
    pension = sum(a.get("annualQualifyingPension",0) for a in people)
    ss = sum(a.get("socialSecurityBenefits",{}).get("gross",0) for a in people)
    lo,hi = (32000,44000) if joint else (25000,34000)
    # Full prior benefit alternative, prior ANCHOR plus Freeze plus three Stay installments.
    cash = 1500+50+(8500-8000)+.75*(.5*8000-1750)
    prior_income = cash if old and senior_benefit and row["tenure"]=="owner" else 0
    provisional = earned+pension+prior_income+ss/2
    taxable_ss = min(.85*ss,.5*min(ss,max(0,min(hi,provisional)-lo))+.85*max(0,provisional-hi))
    initial = earned+pension+prior_income+taxable_ss
    eic = 0
    if earned and initial<((26820,58863,65899) if joint else (19540,51593,58629))[k]:
        assert earned==initial
        amounts = bands("p736-nm-eic",10) | bands("p736-vt-eic",10)
        eic = amounts[earned//50*50][4*joint+k]
    std = (32200 if joint else 24150 if head else 16100)+old*(1650 if joint else 2050)
    expenses = unit.get("dependentCare",{}).get("persons",[])
    assert all(c["ageAtCare"]<13 for c in expenses)
    fees = sum(c["netExpenses"] for c in expenses) if care else 0
    basis = min(fees,3000*len(expenses),min(wages))
    assert not basis or initial <= (150000 if joint else 75000)
    pct = max(.35,.50-.01*ceil(max(0,initial-15000)/2000))
    cdcc = min(whole(basis*pct),federal(max(0,initial-std),joint,head))
    saving = 0
    if saver and joint and 60375<initial<=80500:
        saving = .1*sum(min(2000,t+a.get("roth401kAnnual",0)) for a,(_,_,_,t) in zip(people,workers))

    owner = row["tenure"]=="owner"
    bill,_,value = housing("NJ")
    prop = over.get("annualPropertyBill", hh.get("homeValue",housing(home)[2])*bill/value) if owner else 0
    rent = hh.get("monthlyQualifyingRent",housing(home)[1]/12)*hh.get("qualifyingRentMonths",12)
    if partial_rent:
        rent *= .5
    if owner and old:
        prop = 450000*20/1000
    _,q = common(dict(state=home,filingUnit=unit,tenure=row["tenure"]))
    gal = hh["annualMiles"]*1.609344*.09/3.785411784 if "annualMiles" in hh else q["gallons"]
    if hh.get("litresPer100Km")==0:
        gal = 0
    fica = [g-h for g,p,h,t in workers]
    county = gross*over.get("countyEffectivePercentOfGross",0)/100
    city = gross*over.get("cityEffectivePercentOfGross",0)/100
    lines = {"property":prop,"county-income":county,"city-income":city,
             "federal-gasoline":gal*.184,"state-gasoline":gal*(.105+.386+.0005),
             "federal-social-security":sum(.062*min(w,184500) for w in fica),
             "federal-medicare":.0145*sum(fica),
             "federal-additional-medicare":.009*max(0,sum(fica)-(250000 if joint else 200000))}
    pay = [g-h-t if payroll_exempt else g for g,p,h,t in workers]
    for name, rate, cap in [("unemployment",.003825,44800),("workforce",.000425,44800),
                             ("temporary-disability",.0019,171100),("family-leave",.0023,171100)]:
        lines["nj-"+name] = sum(rate*min(cap,w) for w in pay)
    eligible = sum(lines["nj-"+s] for s in ["unemployment","temporary-disability","family-leave"])

    # NJ-1040 lines 15, 20a, 27–31. No SS, basis or additional retirement exclusion in these rows.
    box16 = sum(g-t for g,p,h,t in workers)
    if roth_exempt:
        box16 -= sum(a.get("roth401kAnnual",0) for a in people)
    income = box16+pension
    exclusion = 0
    if pension:
        assert old and (income<=100000 or (single and income<=125000 and box16>3000))
        exclusion = min(pension,100000 if joint else 75000) if income<=100000 else pension*.375
    nj = income-exclusion
    extra = hh.get("annualUnreimbursedMedical",row.get("medical",0)) if medical else 0
    medicare = 12*old*(284.10 if single and box16 else 202.90) if part_b else 0
    premiums = sum(w[1] for w in workers) if premium_deductible else 0
    med = whole(max(0,premiums+extra+medicare-.02*nj))
    exemptions = (n+old)*1000+k*1500
    before = max(0,nj-exemptions-med)
    # Use the documented 2024/25 claim history for seniors. Others proxy 2025 with the current facts.
    freeze = stay = 0
    if old:
        assert max(a["age"] for a in people)-2>=65
        prior = 40000
        claimed = (not owner) if prior_credit is None else prior_credit
        if owner:
            assert 60000<=min(168268,172475)
            freeze = 0 if no_freeze else 8500-8000
            previous = min(8000,1500+250)
            stay = .75*max(0,min(6500,.50*8000)-previous-0) if prior_stay else 0
    else:
        prior,claimed = nj,True
    if full_award:
        prior = 40000
    if reduced:
        prior = 150001
    if owner:
        limit = 1500 if prior<=150000 else 1000 if prior<=250000 else 0
        anchor = min(8500-freeze if old else whole(prop),limit+50*(not claimed))
    else:
        anchor = (450+250*bool(old)+50*(not claimed)) if (taxable or current_only) and prior<=150000 else 0
    if no_anchor or no_cash:
        anchor = 0
    if no_cash:
        freeze = stay = 0

    # The two working-age net bill edits supply the prior award separately.
    # Net cost includes the award once. Line 40a still uses the pre-ANCHOR levy.
    levy = prop
    refund = anchor
    if owner and "annualPropertyBill" in over:
        assert not old and prop >= anchor
        if already_net is None:
            already_net = over.get("propertyReliefAlreadyIncluded",True)
        if already_net:
            levy += anchor
            anchor = 0
    # Continuing Senior Freeze applicants use the PAS-1 amount on H instead.
    h = (8000 if old and pas else levy) if owner else (.18*rent if taxable else 0)
    potential = min(15000,whole(h))
    a,b = resident(max(0,before-potential),single),resident(before,single)
    if round_nj:
        a,b = whole(a),whole(b)
    assert nj==0 or nj>(10000 if single else 20000)
    deduct = a+50<=b and h>0
    pre = a if deduct else b
    deduction = potential if deduct else 0
    base = max(0,before-deduction)
    credit = 50 if h and not deduct else 0
    child = sum(c["age"]<6 for c in kids)*next(v for top,v in
        [(30000,1250),(40000,1000),(50000,750),(60000,500),(80000,250),(500000,0)] if base<=top)
    care_credit = whole(cdcc*max(0,5-max(0,ceil(base/30000)-1))/10)
    current = pre-credit-child-care_credit-whole(.40*eic)
    awards = {"nj-earned-income":whole(.4*eic),"nj-child-credit":child,"nj-child-dependent-care":care_credit,
              "nj-property-tax-election":credit,"nj-anchor-prior-year-proxy":anchor,
              "nj-senior-property-programs":freeze+stay}
    lines["state-income"] = pre-sum(awards.values())

    gifts = hh.get("annualCharitableGifts",row.get("charity",0)) if gift else 0
    interest = hh.get("annualMortgageInterest",row.get("mortgageInterest",0)) if mortgage else 0
    outlay = extra+medicare+sum(p-h for g,p,h,t in workers)
    def other(agi):
        return interest+max(0,min(gifts,.6*agi)-.005*agi)+max(0,outlay-.075*agi)
    standard = std+min(gifts,2000 if joint else 1000)
    receipts = earned+pension+prior_income+ss
    def sales(recovery):
        taxable_spend = hh.get("annualTaxableSpending",spending(home,receipts+recovery,n+k))
        return taxable_spend*over.get("combinedSalesPercent",ordinary_rate)/100
    def price(method):
        paid = max(0,current+county+city+(eligible if method=="itemized-income-tax" else 0))
        item = method!="standard"
        def salt(recovery):
            return min(40400,levy+(paid if method=="itemized-income-tax" else sales(recovery))) if item else 0
        recovery = 0
        if item and owner and not old and refund and not no_benefit:
            assert levy+max(paid,sales(0))<40400
            recovery = min(refund,levy,max(0,other(initial)+salt(0)-standard))
            # No input here oscillates between source cells (#789).
            assert sales(0)==sales(recovery)
        agi = initial+recovery
        enhanced = old*max(0,6000-.06*max(0,agi-(150000 if joint else 75000)))
        allowed = salt(recovery)
        ded = allowed+other(agi) if item else standard
        taxable_income = max(0,agi-ded-enhanced)
        regular = federal(taxable_income,joint,head)
        assert agi<500000
        amti = max(0,initial-prior_income-(other(agi) if item else 0)-(140200 if joint else 90100))
        amt = max(0,.26*amti+.02*max(0,amti-244500)-regular)
        ctc = max(0,2200*k-50*ceil(max(0,agi-(400000 if joint else 200000))/1000))
        available = max(0,regular+amt-cdcc-saving)
        additional = min(max(0,ctc-available),1700*k,.15*max(0,earned-2500))
        net = max(0,available-ctc)-additional-eic
        fed = dict(adjustedGrossIncome=agi,deduction=ded,allowedSalt=allowed,taxableIncome=taxable_income,
                   regularIncomeTax=regular,alternativeMinimumTax=amt,earnedIncomeCredit=eic,
                   additionalChildTaxCredit=additional,childTaxCredit=min(ctc,available),netIncomeTax=net)
        return dict(net=net,method=method,payment=paid,federal=fed,enhanced=enhanced,recovery=recovery)
    choices = [price(m) for m in ("standard","itemized-income-tax","itemized-sales-tax")]
    best = min(choices,key=lambda c:c["net"])
    assert not best["recovery"] or (not eic and not cdcc)
    lines["sales"] = sales(best["recovery"])
    lines["federal-income"] = best["net"]
    return dict(**best,lines=lines,credits=awards,total=sum(lines.values()),freeze=freeze,stay=stay,
                pre=pre,base=base,med=med,exclusion=exclusion,nj=nj,deduction=deduction,choices=choices)

def calculate(row,quantities,cells):
    ref = compute(row)
    lines = ref["lines"]
    for f in ("state_gasoline","federal_gasoline"):
        assert abs(cells[f]-lines[f.replace("_","-")])<1e-7
    if cells["property"] is not None:
        assert abs(cells["property"]-lines["property"])<1e-7
    assert abs(cells["sales"]*6.625/6.60-lines["sales"])<1e-7
    result = {k:v for k,v in lines.items() if not k.startswith("federal-") and k!="state-gasoline"}
    result.update(ref["credits"])
    result.update({"nj-medical":ref["med"],"nj-h-deduction":ref["deduction"],"nj-freeze":ref["freeze"],
                   "nj-stay":ref["stay"],"state-refund":sum(ref["credits"].values()),
                   "nj-before":ref["pre"],"local-refund":0,"nj-other-employee":0,"nj-other-credits":0})
    if ref["stay"]:
        result["review-anchor"] = ref["credits"]["nj-anchor-prior-year-proxy"]
        result["review-relief"] = 1500+ref["freeze"]+ref["stay"]
    if "senior-working" in row["profile"]:
        # Change only the imputed premium and the PAS amount. Leave PE's continuous
        # schedule and cents in tenant rent to measure the remaining filing difference.
        h = 8000 if row["tenure"]=="owner" else .18*quantities["rent"]
        if len(quantities["workers"])==1:
            result["review-nj-return"] = .0637*(ref["nj"]-2000-h)-2126.25
        else:
            result["review-nj-return"] = 280+.0175*(ref["nj"]-3000-h-20000)
    return result
