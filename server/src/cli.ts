/**
 * Operator commands, run where the API runs and with the same environment:
 *   npm run admin -- add-company "<name>" <domain> [ADMIN_APPROVAL|DOMAIN_EMAIL]
 *   npm run admin -- grant <email> COMPANY_ADMIN|PLATFORM_ADMIN|EMPLOYEE
 * (In production, after `npm run build`, use `npm run admin:prod -- ...`; in the Docker image, `node dist/cli.js ...`.)
 *
 * Going live on an empty database: add the first company, sign up on the website with an address at its domain, then
 * grant that account PLATFORM_ADMIN (or COMPANY_ADMIN). After that, everything is managed in the website.
 */
import mongoose from 'mongoose';
import type { CompanyDoc } from './db/models.js';
import { loadConfig } from './config.js';
import { connectDatabase } from './db/connect.js';
import { AuditLog, Company, User, isDuplicate } from './db/models.js';

const USAGE = `Usage:
  add-company "<name>" <domain> [ADMIN_APPROVAL|DOMAIN_EMAIL]
  grant <email> COMPANY_ADMIN|PLATFORM_ADMIN|EMPLOYEE`;
const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const ROLES = ['COMPANY_ADMIN', 'PLATFORM_ADMIN', 'EMPLOYEE'] as const;

const [command, a, b, c] = process.argv.slice(2);

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

if (command === 'add-company') {
  if (!a || a.trim().length < 2 || !b || !DOMAIN.test(b.trim().toLowerCase())) fail(USAGE);
  if (c && c !== 'ADMIN_APPROVAL' && c !== 'DOMAIN_EMAIL') fail(USAGE);
} else if (command === 'grant') {
  if (!a || !ROLES.includes(b as (typeof ROLES)[number])) fail(USAGE);
} else {
  fail(USAGE);
}

const disconnect = await connectDatabase(loadConfig());
try {
  if (command === 'add-company') {
    const domain = b.trim().toLowerCase();
    try {
      const company = await Company.create({
        name: a.trim().replace(/\s+/g, ' '),
        domains: [domain],
        // The schema rejects anything outside its two policies.
        verificationPolicy: (c ?? 'ADMIN_APPROVAL') as CompanyDoc['verificationPolicy'],
      });
      await AuditLog.create({
        actorId: null,
        companyId: company._id,
        action: 'COMPANY_CREATED',
        targetType: 'company',
        targetId: String(company._id),
        reason: `cli: ${domain}`,
      });
      console.log(
        `Added ${company.name} (${domain}), joining policy ${company.verificationPolicy}. People can now sign up with @${domain} addresses.`,
      );
    } catch (e) {
      if (isDuplicate(e)) {
        console.error(`A company already uses the domain ${domain}.`);
        process.exitCode = 1;
      } else throw e;
    }
  } else {
    const user = await User.findOne({ email: a.trim().toLowerCase() });
    if (!user) {
      console.error(`No account with the email ${a}. They need to sign up (and verify their email) first.`);
      process.exitCode = 1;
    } else if (user.status !== 'ACTIVE' && user.status !== 'PENDING_APPROVAL') {
      console.error(`That account is ${user.status}; it must have verified its email and not be suspended or leaving.`);
      process.exitCode = 1;
    } else {
      const wasWaiting = user.status === 'PENDING_APPROVAL';
      // The operator vouches for this person, so an account waiting for approval is approved too.
      user.status = 'ACTIVE';
      user.companyApproved = true;
      user.role = b as (typeof ROLES)[number];
      await user.save();
      await AuditLog.create({
        actorId: null,
        companyId: user.companyId,
        action: 'ROLE_CHANGED',
        targetType: 'user',
        targetId: String(user._id),
        reason: `cli: ${b}`,
      });
      console.log(`${user.email} is now ${b}${wasWaiting ? ' (and approved)' : ''}.`);
    }
  }
} finally {
  await disconnect();
  await mongoose.disconnect();
}
