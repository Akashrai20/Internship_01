'use strict';

const express = require('express');
const { getStatusFeed } = require('../controllers/statusFeedController');

const router = express.Router();

router.get('/', getStatusFeed);

module.exports = router;
