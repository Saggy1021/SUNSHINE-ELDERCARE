require('dotenv').config({ path: '.env.production' });
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

async function main() {
  const carePlans = await prisma.carePlan.findMany({ select: { name: true, slug: true }});
  const plans = await prisma.plan.findMany({ select: { name: true }});
  const addOns = await prisma.addOn.findMany({ select: { name: true, price: true }});
  
  console.log('CarePlans:', carePlans);
  console.log('Plans:', plans);
  console.log('AddOns:', addOns);
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect());
