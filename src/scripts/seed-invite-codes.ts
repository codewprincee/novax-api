import mongoose from 'mongoose';
import { InviteCode } from '../models/InviteCode.js';
import dotenv from 'dotenv';

dotenv.config();

const INVITE_CODES = [
  'EARLYBIRD',
  'NOVAX2025',
  'BETAUSER',
  'CREATOR10',
  'SOCIALX',
  'LAUNCH100',
  'TESTCODE',
  'FIRSTUSER',
  'ALPHA2025',
  'EXCLUSIVE',
];

async function seedInviteCodes() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/novax');
    console.log('Connected to MongoDB');

    console.log('Seeding invite codes...');

    for (const code of INVITE_CODES) {
      const existing = await InviteCode.findOne({ code });

      if (existing) {
        console.log(`Invite code "${code}" already exists, skipping...`);
        continue;
      }

      await InviteCode.create({ code });
      console.log(`Created invite code: ${code}`);
    }

    console.log('\nSeeding complete!');
    console.log(`Total invite codes available: ${INVITE_CODES.length}`);

    // List all codes
    const allCodes = await InviteCode.find({});
    console.log('\nAll invite codes in database:');
    allCodes.forEach(c => {
      console.log(`  - ${c.code} (used by: ${c.usedBy || 'nobody'})`);
    });

    process.exit(0);
  } catch (error) {
    console.error('Error seeding invite codes:', error);
    process.exit(1);
  }
}

seedInviteCodes();
