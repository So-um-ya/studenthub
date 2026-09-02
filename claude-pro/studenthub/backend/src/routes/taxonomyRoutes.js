'use strict';

const { Router } = require('express');

const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/authorize');

/**
 * Colleges, categories and skills — the shared vocabulary.
 *
 * All three are readable without an account: the register form needs the college
 * list, and the filter panels need categories and skills before anyone has
 * signed in. Writes are admin-only, because the taxonomy is what makes search
 * comparable across campuses — students extend it by using skills, not by
 * inventing categories.
 *
 * Three routers, one file, since they are three small aspects of one idea.
 */

const colleges = Router();
colleges.get('/', validate(v.taxonomy.listColleges), c.taxonomy.listColleges);
colleges.get('/slug/:slug', validate(v.taxonomy.getCollegeBySlug), c.taxonomy.getCollegeBySlug);
colleges.get('/:id', validate(v.taxonomy.getCollege), c.taxonomy.getCollege);
colleges.get('/:id/stats', validate(v.taxonomy.getCollege), c.taxonomy.getCollegeStats);
colleges.post('/', authenticate, requireAdmin, validate(v.taxonomy.createCollege), c.taxonomy.createCollege);
colleges.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validate(v.taxonomy.updateCollege),
  c.taxonomy.updateCollege
);

const categories = Router();
categories.get('/', validate(v.taxonomy.listCategories), c.taxonomy.listCategories);
categories.get('/:slug', validate(v.taxonomy.getCategoryBySlug), c.taxonomy.getCategoryBySlug);
categories.post(
  '/',
  authenticate,
  requireAdmin,
  validate(v.taxonomy.createCategory),
  c.taxonomy.createCategory
);
categories.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validate(v.taxonomy.updateCategory),
  c.taxonomy.updateCategory
);

const skills = Router();
skills.get('/', validate(v.taxonomy.listSkills), c.taxonomy.listSkills);

module.exports = { colleges, categories, skills };
