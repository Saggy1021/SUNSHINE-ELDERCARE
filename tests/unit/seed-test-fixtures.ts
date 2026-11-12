import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// FAIL-CLOSED DATABASE SAFEGUARD
const targetUrl = process.env.DATABASE_URL || '';
if (!targetUrl) {
  console.error('FATAL: DATABASE_URL is not set.');
  process.exit(1);
}
const parsed = new URL(targetUrl);
if (parsed.hostname !== '127.0.0.1' || parsed.port !== '5434' || parsed.pathname !== '/sunshine_test') {
  console.error(`FATAL: Connection target rejected. Must be 127.0.0.1:5434/sunshine_test. Found: ${parsed.host}${parsed.pathname}`);
  process.exit(1);
}
if (targetUrl.includes('supabase') || targetUrl.includes('neon') || targetUrl.includes('vercel') || targetUrl.includes('aws')) {
  console.error('FATAL: Remote host pattern detected in DATABASE_URL.');
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: targetUrl }
  }
});

async function main() {
  console.log('Seeding synthetic test accounts into verified local test database...');

  // Standard synthetic test password: TestPassword123!
  const passwordHash = await bcrypt.hash('TestPassword123!', 10);

  // 1. Fetch System Roles
  const ownerRole = await prisma.role.findUnique({ where: { name: 'Owner' } });
  const superAdminRole = await prisma.role.findUnique({ where: { name: 'Super Admin' } });

  if (!ownerRole || !superAdminRole) {
    throw new Error('Required system roles (Owner, Super Admin) not found. Run base seed first.');
  }

  // 2. Synthetic Owner
  const owner = await prisma.user.upsert({
    where: { email: 'info.sunshineeldercare@gmail.com' },
    update: { passwordHash, role: 'OWNER', status: 'ACTIVE' },
    create: {
      email: 'info.sunshineeldercare@gmail.com',
      name: 'Synthetic Owner',
      passwordHash,
      role: 'OWNER',
      status: 'ACTIVE',
      emailVerified: new Date()
    }
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: owner.id, roleId: ownerRole.id } },
    update: {},
    create: { userId: owner.id, roleId: ownerRole.id }
  });
  console.log('  ✓ Synthetic Owner seeded (info.sunshineeldercare@gmail.com)');

  // 3. Synthetic Admin
  const admin = await prisma.user.upsert({
    where: { email: 'admin.test@sunshine.local' },
    update: { passwordHash, role: 'ADMIN', status: 'ACTIVE' },
    create: {
      email: 'admin.test@sunshine.local',
      name: 'Synthetic Admin',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: new Date()
    }
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: superAdminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: superAdminRole.id }
  });
  console.log('  ✓ Synthetic Admin seeded (admin.test@sunshine.local)');

  // 4. Synthetic Caregiver (Employee)
  const employeeUser = await prisma.user.upsert({
    where: { email: 'caregiver.test@sunshine.local' },
    update: { passwordHash, role: 'EMPLOYEE', status: 'ACTIVE' },
    create: {
      email: 'caregiver.test@sunshine.local',
      name: 'Priya Sharma',
      passwordHash,
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      emailVerified: new Date()
    }
  });

  const employee = await prisma.employee.upsert({
    where: { employeeId: 'SEC/EMP/101' },
    update: { userId: employeeUser.id },
    create: {
      employeeId: 'SEC/EMP/101',
      firstName: 'Priya',
      lastName: 'Sharma',
      designation: 'Senior Caregiver',
      contactNumber: '9876543211',
      email: 'caregiver.test@sunshine.local',
      status: 'ACTIVE',
      userId: employeeUser.id
    }
  });
  console.log('  ✓ Synthetic Caregiver seeded (caregiver.test@sunshine.local)');

  // 5. Synthetic Member
  const memberUser = await prisma.user.upsert({
    where: { email: 'member.test@sunshine.local' },
    update: { passwordHash, role: 'MEMBER', status: 'ACTIVE' },
    create: {
      email: 'member.test@sunshine.local',
      name: 'Ananya Sen',
      passwordHash,
      role: 'MEMBER',
      status: 'ACTIVE',
      emailVerified: new Date()
    }
  });

  // MemberProfile
  await prisma.memberProfile.upsert({
    where: { userId: memberUser.id },
    update: {},
    create: {
      userId: memberUser.id,
      memberId: 'SEC/M/1001',
      firstName: 'Ananya',
      lastName: 'Sen',
      dateOfBirth: new Date('1955-04-12'),
      gender: 'Female',
      mobileNumber: '9876543210',
      serviceAddress: '12 Salt Lake Sector V, Kolkata 700091',
      nearestLandmark: 'Near RDB Boulevard'
    }
  });

  // EmergencyContact
  await prisma.emergencyContact.upsert({
    where: { userId: memberUser.id },
    update: {},
    create: {
      userId: memberUser.id,
      fullName: 'Rahul Sen',
      relationship: 'Son',
      phone: '9876543299',
      address: 'Kolkata, WB'
    }
  });

  // Fetch CarePlan and variant for synthetic subscription
  const shieldShine = await prisma.carePlan.findUnique({
    where: { slug: 'shield-shine' },
    include: { variants: true }
  });

  if (shieldShine && shieldShine.variants.length > 0) {
    const singleVariant = shieldShine.variants.find(v => v.variantType === 'SINGLE') || shieldShine.variants[0];

    const subscription = await prisma.subscription.upsert({
      where: { providerSubId: 'SUB_SYNTH_1001' },
      update: { status: 'ACTIVE' },
      create: {
        userId: memberUser.id,
        carePlanId: shieldShine.id,
        variantType: singleVariant.variantType,
        durationMonths: 12,
        startDate: new Date(),
        status: 'ACTIVE',
        providerSubId: 'SUB_SYNTH_1001'
      }
    });

    // Elder & CareCase for active subscription
    const elder = await prisma.elder.upsert({
      where: { id: 'ELDER_SYNTH_1001' },
      update: {},
      create: {
        id: 'ELDER_SYNTH_1001',
        userId: memberUser.id,
        relationship: 'Self',
        firstName: 'Ananya',
        lastName: 'Sen',
        dateOfBirth: new Date('1955-04-12'),
        gender: 'Female',
        contactNumber: '9876543210',
        address: '12 Salt Lake Sector V, Kolkata 700091',
        city: 'Kolkata',
        status: 'ACTIVE'
      }
    });

    const careCase = await prisma.careCase.upsert({
      where: { id: 'CASE_SYNTH_1001' },
      update: { status: 'ACTIVE' },
      create: {
        id: 'CASE_SYNTH_1001',
        elderId: elder.id,
        subscriptionId: subscription.id,
        status: 'ACTIVE',
        startDate: new Date(),
        operationalNotes: 'Synthetic active care case for local portal testing'
      }
    });

    // Care Assignment linking Employee to Member's CareCase
    await prisma.careAssignment.upsert({
      where: { id: 'ASSIGN_SYNTH_1001' },
      update: { status: 'ACTIVE' },
      create: {
        id: 'ASSIGN_SYNTH_1001',
        careCaseId: careCase.id,
        employeeId: employee.id,
        role: 'PRIMARY_CAREGIVER',
        status: 'ACTIVE'
      }
    });

    // Care Visit
    await prisma.careVisit.upsert({
      where: { id: 'VISIT_SYNTH_1001' },
      update: { status: 'SCHEDULED' },
      create: {
        id: 'VISIT_SYNTH_1001',
        careCaseId: careCase.id,
        assignedEmpId: employee.id,
        scheduledStart: new Date(Date.now() + 86400000), // Tomorrow
        scheduledEnd: new Date(Date.now() + 90000000),
        status: 'SCHEDULED',
        operationalNotes: 'Initial monthly health check-in'
      }
    });
  }

  console.log('  ✓ Synthetic Member seeded with profile, emergency contact, active subscription, and assigned caregiver');
  console.log('All synthetic acceptance test fixtures created successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
