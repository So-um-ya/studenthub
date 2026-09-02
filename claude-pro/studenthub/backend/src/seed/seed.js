'use strict';

const mongoose = require('mongoose');
const { User, StudentProfile, College, Service, Category, Skill } = require('../models');
const env = require('../config/env');
const logger = require('../config/logger');
const authService = require('../services/authService');
const aiClient = require('../services/aiClient');

async function seed() {
  const fresh = process.argv.includes('--fresh');

  logger.info(`Connecting to ${env.mongoUri}...`);
  await mongoose.connect(env.mongoUri);

  if (fresh) {
    logger.info('Dropping database for fresh seed...');
    await mongoose.connection.db.dropDatabase();
  }

  // Ensure AI is available to generate embeddings
  if (!(await aiClient.isAvailable({ force: true }))) {
    logger.warn('AI Service is not running on port 8000. Semantic embeddings won\'t be generated, but seeding will continue.');
  }

  // 1. COLLEGES
  const [] = await College.insertMany([
    { name: 'ABC University', city: 'Bangalore', state: 'KA', emailDomain: 'abc.edu', status: 'ACTIVE' },
    { name: 'XYZ College', city: 'Delhi', state: 'DL', emailDomain: 'xyz.edu', status: 'ACTIVE' }
  ]);
  const colleges = await College.find();
  const abc = colleges.find(c => c.name === 'ABC University');
  const xyz = colleges.find(c => c.name === 'XYZ College');

  // 2. CATEGORIES
  const categories = await Category.insertMany([
    { name: 'Programming', slug: 'programming', icon: 'code' },
    { name: 'Media', slug: 'media', icon: 'video' },
    { name: 'Design', slug: 'design', icon: 'pen-tool' },
    { name: 'Tutoring', slug: 'tutoring', icon: 'book' }
  ]);
  const progCat = categories.find(c => c.slug === 'programming')._id;
  const mediaCat = categories.find(c => c.slug === 'media')._id;

  // 3. SKILLS
  await Skill.insertMany([
    { name: 'Java', slug: 'java', category: progCat },
    { name: 'Spring Boot', slug: 'spring-boot', category: progCat },
    { name: 'Python', slug: 'python', category: progCat },
    { name: 'Video Editing', slug: 'video-editing', category: mediaCat },
    { name: 'Photography', slug: 'photography', category: mediaCat }
  ]);

  // 4. USERS & PROFILES
  // Rahul - Java Expert
  const { user: rahul } = await authService.register({
    name: 'Rahul Sharma',
    email: 'rahul@abc.edu',
    password: 'password123',
    collegeId: String(abc._id),
    userAgent: 'seed-script'
  });

  await StudentProfile.findOneAndUpdate(
    { user: rahul._id },
    {
      bio: 'I build robust Java applications and help fellow students debug their projects.',
      department: 'Computer Science',
      year: 3,
      skillSlugs: ['java', 'spring-boot'],
      rating: 4.8,
      completedJobs: 18
    }
  );

  await Service.create({
    owner: rahul._id,
    title: 'Java Project Debugging & Tutoring',
    description: 'I will find and fix bugs in your Java (Spring Boot) assignment or project.',
    categorySlug: 'programming',
    skillSlugs: ['java', 'spring-boot'],
    pricingType: 'HOURLY',
    price: 300,
    status: 'ACTIVE'
  });

  // Ananya - Video Editor
  const { user: ananya } = await authService.register({
    name: 'Ananya Gupta',
    email: 'ananya@xyz.edu',
    password: 'password123',
    collegeId: String(xyz._id),
    userAgent: 'seed-script'
  });

  await StudentProfile.findOneAndUpdate(
    { user: ananya._id },
    {
      bio: 'Creative multimedia student focusing on crisp video edits for fests and clubs.',
      department: 'Media Studies',
      year: 2,
      skillSlugs: ['video-editing', 'photography'],
      rating: 4.9,
      completedJobs: 24
    }
  );

  await Service.create({
    owner: ananya._id,
    title: 'Event Video Editing / Photography',
    description: 'I edit 5-minute promotional videos and reels for college events under a tight budget.',
    categorySlug: 'media',
    skillSlugs: ['video-editing', 'photography'],
    pricingType: 'FIXED',
    price: 1500,
    status: 'ACTIVE'
  });

  // Vikram - Python Tutor (Same college as Ananya)
  const { user: vikram } = await authService.register({
    name: 'Vikram Singh',
    email: 'vikram@xyz.edu',
    password: 'password123',
    collegeId: String(xyz._id),
    userAgent: 'seed-script'
  });

  await StudentProfile.findOneAndUpdate(
    { user: vikram._id },
    {
      bio: 'Python enthusiast. I help beginners grasp data structures and algorithms.',
      department: 'IT',
      year: 4,
      skillSlugs: ['python'],
      rating: 4.5,
      completedJobs: 5
    }
  );

  await Service.create({
    owner: vikram._id,
    title: 'Affordable Python Tutoring',
    description: '1-on-1 python mentoring for exams and assignments.',
    categorySlug: 'tutoring',
    skillSlugs: ['python'],
    pricingType: 'HOURLY',
    price: 150,
    status: 'ACTIVE'
  });

  logger.info('Database seeded successfully.');
  logger.info('Demo Users: (Password is password123 for all)');
  logger.info('  - rahul@abc.edu   (Java Expert)');
  logger.info('  - ananya@xyz.edu  (Video/Photo Editor)');
  logger.info('  - vikram@xyz.edu  (Python Tutor)');

  process.exit(0);
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
