'use strict';

const express = require('express');
const requireJson = require('../middleware/requireJson');
const { handleCallbackJobWebhook } = require('../controllers/webhookController');

const router = express.Router();

router.post('/callback-job', requireJson, handleCallbackJobWebhook);

module.exports = router;
