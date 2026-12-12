# Insurance and liability: position and questions

> **Not legal or insurance advice.** This sets out what CommuteX does and does not do, the risks to cover, the questions to put
> to an insurance broker and a lawyer, and a list of safeguards. **Do not rely on any answer here as the law or as cover.** Cover
> and law depend on the vehicle, the policy wording and the state. Get written answers.

## 1. The situation in one paragraph

CommuteX helps coworkers share a journey they were already going to make, in a **private vehicle**, with **no fare, profit or
commission**. CommuteX owns no vehicle, employs no driver, holds no money and does not check licences or insurance (drivers
confirm these themselves). The main risks are: injury or damage in a road accident; a passenger or driver's behaviour; and
questions about whether ordinary insurance still pays when passengers are carried for shared costs.

## 2. Who might be liable, in plain terms

| Who | Exposure |
|---|---|
| **The driver** | Road-accident liability to passengers and others; their own motor policy's terms |
| **The rider** | Their own injury cover; damage they cause |
| **The employer company** | Possibly duty-of-care questions for commute arrangements it promotes; group personal accident or employee cover that may or may not extend to commuting |
| **CommuteX (the operator)** | Claims that the platform was negligent (for example a safety-report failure), data protection and cyber incidents, contract and consumer claims |

## 3. Questions for an insurance broker (cover for drivers and riders)

Ask **in writing**, for a typical Indian private car and a two-wheeler, and keep the answers:

1. Does a standard **private car policy** (comprehensive and third-party) still respond if the driver carries coworkers who
   contribute **to fuel costs only**? Does the policy treat that as "hire or reward", which many policies exclude?
2. Are **passengers in a private car** covered under the **compulsory third-party** liability, or only under an optional
   passenger cover? Is there a difference for **unpaid ("gratuitous") passengers**?
3. Is there an **add-on or endorsement** for carrying passengers in a private vehicle (sometimes "legal liability to paid
   drivers/passengers" or "passenger cover")? Cost, and who buys it (driver, employer)?
4. For **two-wheelers**: is a **pillion passenger** covered, and under which cover? What helmet conditions apply?
5. Does the driver's **personal accident (owner-driver) cover** apply while commuting with passengers?
6. What happens to a **claim** if the insurer later says the trip was "commercial"? What evidence helps show it was not
   (no fares, shared cost only)?
7. Do **employer group personal accident** or **employee compensation** policies cover **commuting accidents**, including when
   a coworker drives?
8. Can a **company** buy a **group policy** that covers its employees as passengers on arranged shared commutes?

## 4. Questions for a lawyer (law)

1. How do the **Motor Vehicles Act, 1988**, the central **Motor Vehicle Aggregator Guidelines** and **each state's** rules treat
   **sharing a private vehicle for cost contribution**? Is a **cap** (for example fuel and upkeep only, no profit) needed, and
   what wording should the terms use?
2. In which **states** will you launch? Do any require a permit, registration, or specific carpool rules?
3. Could CommuteX be treated as an **aggregator** or **intermediary** under any rule, and what would that require?
4. What are the **operator's duties and exposure** as an **intermediary** under the IT Act (safe-harbour conditions)?
5. How enforceable is the **limitation of liability** in the terms, and what must it say to be fair under consumer law?
6. What is the **employer's exposure** for commutes it encourages, and what should the **company agreement** say to allocate it?
7. **POSH Act:** confirm how sexual-harassment complaints arising from a shared commute must be handled by the company's
   Internal Committee (see the safety-report procedure).
8. DPDP Act points in the **privacy policy**: roles of the company and the operator, retention of reports, cross-border
   processing, breach notification.

## 5. Insurance the operator should consider buying

Ask a broker to quote and advise (not an endorsement of any product):

- **Commercial general liability**, including bodily injury and property damage claims connected to the service.
- **Professional indemnity (errors and omissions) / technology liability**: claims that the software or process failed (for
  example a safety report not delivered).
- **Cyber liability**: a data breach, regulator costs, notification and restoration costs.
- **Directors and officers** cover, if there are directors.

## 6. What CommuteX already does to reduce risk

| Safeguard | Status |
|---|---|
| Only coworkers of a company that joined; the company controls access | Built |
| Drivers must accept the **safety rules** (licence, registration, insurance valid; seat limits; belts or helmets; "CommuteX does not check these") before adding a vehicle | Built |
| **No payments, fares or commissions**; only a suggested share of running costs, labelled an estimate | Built |
| Vehicle shown as **Verified** (company checked) or **Self-declared**, never implied to be safe | Built |
| Company admins can **verify or reject** vehicles and **suspend** people; rejecting a vehicle cancels its rides | Built |
| **Report, block, rate**; reports go to company admins, who are notified | Built |
| **Emergency page** (112 first), clear statement that CommuteX cannot send help | Built |
| Live location **opt-in**, only for people on the ride, only in the ride window, deleted afterwards | Built |
| Terms: assumption of ordinary road risk, own-insurance reminder, limitation of liability | Draft: needs lawyer |
| Company agreement allocating responsibilities | **Not written** |
| **Driver document checks**: a company admin confirms licence, registration certificate and insurance, records the **insurance end date**, and rides stop when it passes | **Built** (decided for the pilot). See DRIVER_DOCUMENT_CHECKS.md |
| Evidence that a trip was not commercial (no payment records) | By design: no money flows through CommuteX |

## 7. Decisions (taken for the pilot) and what is left

**Decided:** cars only (two-wheelers off); the company checks drivers' documents and CommuteX stops rides when the recorded
insurance expires; cost sharing stays a guide with a fuel-and-upkeep-only rule; the first release is a closed pilot with written
consent and a briefing (PILOT_PLAN.md). **Still to do:** the broker and lawyer answers above, and the company agreement.

The original list of decisions, for reference:

1. **Who may be a driver**: only after the company has checked licence and insurance (stronger), or self-declaration (current)?
2. **Two-wheelers**: allow (helmets, pillion insurance) or keep off for the pilot (it is off by default)?
3. **Cost contribution**: keep as a guide, or show a maximum? Remove the suggested amount if your lawyer prefers.
4. **Pilot scope**: one company, one city, a limited number of people, with written consent and a briefing.
5. Whether to ask each **company** to confirm its **group insurance** position in the company agreement.

## 8. Email you can send to a broker (edit freely)

> Subject: Insurance advice for an employee commute-sharing app (India)
>
> Hello [Broker],
>
> We are launching **CommuteX**, an app that lets employees of the same company share their commute in the driver's **private
> car or two-wheeler**. There are **no fares or commissions**; riders may contribute **only towards fuel and upkeep**, and the
> app holds no money. We own no vehicles and employ no drivers.
>
> Please advise in writing: (1) whether a standard private motor policy keeps covering the driver and passengers in this
> situation, and what could cause a claim to be refused; (2) options to extend cover for passengers and pillion riders; (3)
> whether an employer's group accident cover can include these commutes; and (4) quotes for general liability, technology
> liability and cyber cover for our company.
>
> We plan to launch in [CITY/STATE] with about [N] users in [N] companies. Can we book a call this week?
>
> Thanks, [Name, role, company, phone]
