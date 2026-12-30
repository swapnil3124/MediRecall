import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { AdminUser } from '../models/AdminUser';

async function seed() {
  const email = process.env.SEED_ADMIN_EMAIL || 'admin@medirecall.local';
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME || 'Team Helios Admin';

  if (!password || password.length < 10) {
    throw new Error('Set SEED_ADMIN_PASSWORD (at least 10 characters) before running seed:admin');
  }

  await mongoose.connect(env.mongodbUri);
  const existing = await AdminUser.findOne({ email: email.toLowerCase() });
  const passwordHash = await bcrypt.hash(password, 12);

  if (existing) {
    existing.passwordHash = passwordHash;
    existing.name = name;
    existing.isActive = true;
    await existing.save();
    console.log(`Updated existing admin user: ${email}`);
  } else {
    await AdminUser.create({
      email: email.toLowerCase(),
      name,
      passwordHash,
      role: 'ADMIN',
      isActive: true,
    });
    console.log(`Created admin user: ${email}`);
  }

  await mongoose.connection.close();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
