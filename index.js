require('dotenv').config();
const express = require('express');
const path = require('path');
const http = require('https');
const { Configuration, PlaidApi, PlaidEnvironments } = require('plaid');
const app = express();


const fs = require('fs');
const dataFile = path.join(__dirname, 'data.json');

// Helper functions to read/write data
function readData() {
  try {
    if (fs.existsSync(dataFile)) {
      const data = fs.readFileSync(dataFile, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error reading data file:', error);
  }
  // Return default structure if file doesn't exist or error occurs
  return { 
    users: {},      // Store user access tokens: { userId: { access_token, item_id, created_at } }
    transactions: {} // Store transactions: { userId: [array of transactions] }
  };
}

function writeData(data) {
  try {
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error writing data file:', error);
    return false;
  }
}

function saveUserToken(userId, accessToken, itemId) {
  const data = readData();
  data.users[userId] = {
    access_token: accessToken,
    item_id: itemId,
    created_at: new Date().toISOString()
  };
  writeData(data);
}

function getUserToken(userId) {
  const data = readData();
  return data.users[userId] || null;
}

function saveTransactions(userId, transactions) {
  const data = readData();
  
  // Initialize user's transactions array if it doesn't exist
  if (!data.transactions[userId]) {
    data.transactions[userId] = [];
  }
  
  // Create a map of existing transaction IDs for quick lookup
  const existingIds = new Set(
    data.transactions[userId].map(t => t.transaction_id)
  );
  
  // Add new transactions (avoid duplicates)
  transactions.forEach(transaction => {
    if (!existingIds.has(transaction.transaction_id)) {
      data.transactions[userId].push({
        ...transaction,
        saved_at: new Date().toISOString()
      });
    }
  });
  
  // Sort by date (newest first)
  data.transactions[userId].sort((a, b) => 
    new Date(b.date) - new Date(a.date)
  );
  
  writeData(data);
}

function getSavedTransactions(userId) {
  const data = readData();
  return data.transactions[userId] || [];
}


// Middleware to parse JSON bodies (needed for POST requests)
app.use(express.json());

// Initialize Plaid client
const configuration = new Configuration({
  basePath: PlaidEnvironments.sandbox, // Use 'sandbox' for testing, 'production' for live
  baseOptions: {
    headers: {
      'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID,
      'PLAID-SECRET': process.env.PLAID_SECRET,
    },
  },
});

const client = new PlaidApi(configuration);

// Your existing home route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'home.html'));
});

// Plaid API route
app.post('/api/create_link_token', async function (req, res) {
  // For testing, you can use a hardcoded user ID
  // In production, you'd get this from your database
  const clientUserId = req.body.userId || 'test-user-123'; // Get from request or use default
  
  // Alternative: If you have a User model/database
  // const user = await User.find(...);
  // const clientUserId = user.id;

  const request = {
    user: {
      client_user_id: clientUserId,
    },
    client_name: 'Plaid Test App',
    products: ['auth', 'transactions'],
    language: 'en',
    webhook: 'https://webhook.example.com',
    //redirect_uri: 'http://localhost:3000/oauth-page.html', // Update for local testing
    country_codes: ['US'],
  };

  try {
    const createTokenResponse = await client.linkTokenCreate(request);
    res.json(createTokenResponse.data);
  } catch (error) {
    console.error('Plaid error:', error);
    res.status(500).json({ 
      error: 'Failed to create link token',
      details: error.response?.data || error.message 
    });
  }
});

// Exchange public_token for access_token
app.post('/api/exchange_public_token', async function (req, res) {
    const { public_token, userId } = req.body;
    const user_id = userId || 'test-user-123';
    
    try {
      const response = await client.itemPublicTokenExchange({
        public_token: public_token,
      });
      
      const access_token = response.data.access_token;
      const item_id = response.data.item_id;
      
      // Save to JSON file
      saveUserToken(user_id, access_token, item_id);
      
      res.json({
        access_token: access_token,
        item_id: item_id,
        message: 'Token saved successfully'
      });
    } catch (error) {
      console.error('Plaid error:', error);
      res.status(500).json({ 
        error: 'Failed to exchange public token',
        details: error.response?.data || error.message 
      });
    }
  });
  
// Fetch transactions
app.post('/api/transactions', async function (req, res) {
    const { access_token, userId } = req.body;
    const user_id = userId || 'test-user-123';
    
    // Get transactions from the last 30 days
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);
    const endDate = new Date();
  
    try {
      const response = await client.transactionsGet({
        access_token: access_token,
        start_date: startDate.toISOString().split('T')[0], // Format: YYYY-MM-DD
        end_date: endDate.toISOString().split('T')[0],
      });
      
      // Save transactions to JSON file
      saveTransactions(user_id, response.data.transactions);
      
      res.json({
        transactions: response.data.transactions,
        accounts: response.data.accounts,
        saved: response.data.transactions.length,
        message: 'Transactions fetched and saved successfully'
      });
    } catch (error) {
      console.error('Plaid error:', error);
      res.status(500).json({ 
        error: 'Failed to fetch transactions',
        details: error.response?.data || error.message 
      });
    }
  });

// Get saved transactions from JSON file (with userId parameter)
app.get('/api/saved_transactions/:userId', (req, res) => {
  const userId = req.params.userId;
  const transactions = getSavedTransactions(userId);
  
  res.json({
    userId: userId,
    count: transactions.length,
    transactions: transactions
  });
});

// Get saved transactions (default userId from query or default)
app.get('/api/saved_transactions', (req, res) => {
  const userId = req.query.userId || 'test-user-123';
  const transactions = getSavedTransactions(userId);
  
  res.json({
    userId: userId,
    count: transactions.length,
    transactions: transactions
  });
});

// Get user's access token from JSON file (with userId parameter)
app.get('/api/user/:userId', (req, res) => {
  const userId = req.params.userId;
  const user = getUserToken(userId);
  
  if (user) {
    res.json({
      userId: userId,
      access_token: user.access_token,
      item_id: user.item_id,
      created_at: user.created_at
    });
  } else {
    res.status(404).json({ 
      error: 'User not found',
      userId: userId
    });
  }
});

// Get user's access token (default userId from query or default)
app.get('/api/user', (req, res) => {
  const userId = req.query.userId || 'test-user-123';
  const user = getUserToken(userId);
  
  if (user) {
    res.json({
      userId: userId,
      access_token: user.access_token,
      item_id: user.item_id,
      created_at: user.created_at
    });
  } else {
    res.status(404).json({ 
      error: 'User not found',
      userId: userId
    });
  }
});

// Get all users (for debugging/admin)
app.get('/api/users', (req, res) => {
  const data = readData();
  res.json({
    count: Object.keys(data.users).length,
    users: data.users
  });
});

// Query endpoints for data analysis
app.get('/api/query/total_spending/:userId', (req, res) => {
  const { userId } = req.params;
  const transactions = getSavedTransactions(userId);
  const total = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
  
  res.json({
    userId: userId,
    total_spending: total,
    transaction_count: transactions.length
  });
});

app.get('/api/query/categories/:userId', (req, res) => {
  const { userId } = req.params;
  const transactions = getSavedTransactions(userId);
  const byCategory = {};
  
  transactions.forEach(t => {
    const categories = t.category || ['Uncategorized'];
    const category = categories.join(' > ');
    if (!byCategory[category]) {
      byCategory[category] = { count: 0, total: 0 };
    }
    byCategory[category].count++;
    byCategory[category].total += t.amount || 0;
  });
  
  res.json({
    userId: userId,
    categories: byCategory
  });
});

app.get('/api/query/recent/:userId', (req, res) => {
  const { userId } = req.params;
  const limit = parseInt(req.query.limit) || 10;
  const transactions = getSavedTransactions(userId);
  const recent = transactions.slice(0, limit);
  
  res.json({
    userId: userId,
    transactions: recent
  });
});

// Amazon Reviews API endpoint
app.post('/api/amazon-reviews', (req, res) => {
  const { productUrl, country = 'US' } = req.body;
  
  if (!productUrl) {
    return res.status(400).json({ error: 'Product URL is required' });
  }
  
  // Extract ASIN from Amazon product URL
  // Amazon URLs can be in various formats:
  // https://www.amazon.com/dp/B08XXXXX
  // https://www.amazon.com/product-name/dp/B08XXXXX
  // https://www.amazon.com/gp/product/B08XXXXX
  const asinMatch = productUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/);
  
  if (!asinMatch) {
    return res.status(400).json({ error: 'Invalid Amazon product URL. Could not extract ASIN.' });
  }
  
  const asin = asinMatch[1];
  const rapidApiKey = process.env.RAPIDAPI_KEY || '3507076b2emsh246981feaef2c37p1ced20jsn3ffa88ef945e';
  
  // Try to get product reviews using ASIN
  // First, let's try the product-reviews endpoint
  const options = {
    method: 'GET',
    hostname: 'real-time-amazon-data.p.rapidapi.com',
    port: null,
    path: `/product-reviews?asin=${asin}&country=${country}`,
    headers: {
      'x-rapidapi-key': rapidApiKey,
      'x-rapidapi-host': 'real-time-amazon-data.p.rapidapi.com'
    }
  };
  
  const apiReq = http.request(options, function (apiRes) {
    const chunks = [];
    
    apiRes.on('data', function (chunk) {
      chunks.push(chunk);
    });
    
    apiRes.on('end', function () {
      const body = Buffer.concat(chunks);
      try {
        const data = JSON.parse(body.toString());
        res.json({
          success: true,
          asin: asin,
          country: country,
          data: data
        });
      } catch (error) {
        console.error('Error parsing API response:', error);
        res.status(500).json({ 
          error: 'Failed to parse API response',
          details: error.message 
        });
      }
    });
  });
  
  apiReq.on('error', function (error) {
    console.error('Error calling RapidAPI:', error);
    res.status(500).json({ 
      error: 'Failed to fetch reviews from API',
      details: error.message 
    });
  });
  
  apiReq.end();
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});