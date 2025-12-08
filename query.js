const fs = require('fs');
const path = require('path');

const dataFile = path.join(__dirname, 'data.json');

// Load data
function loadData() {
  try {
    const data = fs.readFileSync(dataFile, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error loading data:', error);
    return { users: {}, transactions: {} };
  }
}

// Query functions
function getAllUsers() {
  const data = loadData();
  console.log('\n=== All Users ===');
  console.log(`Total users: ${Object.keys(data.users).length}`);
  Object.keys(data.users).forEach(userId => {
    console.log(`- ${userId}: Created at ${data.users[userId].created_at}`);
  });
}

function getUserTransactions(userId) {
  const data = loadData();
  const transactions = data.transactions[userId] || [];
  console.log(`\n=== Transactions for ${userId} ===`);
  console.log(`Total: ${transactions.length}`);
  return transactions;
}

function getTotalSpending(userId) {
  const transactions = getUserTransactions(userId);
  const total = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
  console.log(`\nTotal Spending: $${total.toFixed(2)}`);
  return total;
}

function getTransactionsByCategory(userId) {
  const transactions = getUserTransactions(userId);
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
  
  console.log('\n=== Spending by Category ===');
  Object.entries(byCategory)
    .sort((a, b) => Math.abs(b[1].total) - Math.abs(a[1].total))
    .forEach(([category, stats]) => {
      console.log(`${category}: $${stats.total.toFixed(2)} (${stats.count} transactions)`);
    });
  
  return byCategory;
}

function getRecentTransactions(userId, limit = 10) {
  const transactions = getUserTransactions(userId);
  const recent = transactions.slice(0, limit);
  
  console.log(`\n=== Recent ${limit} Transactions ===`);
  recent.forEach(t => {
    const date = t.date || 'Unknown';
    const name = t.name || t.merchant_name || 'Unknown';
    const amount = t.amount < 0 ? `-$${Math.abs(t.amount).toFixed(2)}` : `+$${t.amount.toFixed(2)}`;
    console.log(`${date} | ${name} | ${amount}`);
  });
  
  return recent;
}

function getTransactionsByDateRange(userId, startDate, endDate) {
  const transactions = getUserTransactions(userId);
  const filtered = transactions.filter(t => {
    const tDate = new Date(t.date);
    return tDate >= new Date(startDate) && tDate <= new Date(endDate);
  });
  
  console.log(`\n=== Transactions from ${startDate} to ${endDate} ===`);
  console.log(`Total: ${filtered.length}`);
  const total = filtered.reduce((sum, t) => sum + (t.amount || 0), 0);
  console.log(`Total Amount: $${total.toFixed(2)}`);
  
  return filtered;
}

// Command line interface
const command = process.argv[2];
const userId = process.argv[3] || 'test-user-123';

switch (command) {
  case 'users':
    getAllUsers();
    break;
    
  case 'transactions':
    getUserTransactions(userId);
    break;
    
  case 'total':
    getTotalSpending(userId);
    break;
    
  case 'categories':
    getTransactionsByCategory(userId);
    break;
    
  case 'recent':
    const limit = parseInt(process.argv[4]) || 10;
    getRecentTransactions(userId, limit);
    break;
    
  case 'range':
    const startDate = process.argv[4];
    const endDate = process.argv[5];
    if (!startDate || !endDate) {
      console.log('Usage: node query.js range <userId> <startDate> <endDate>');
      console.log('Example: node query.js range test-user-123 2025-12-01 2025-12-31');
    } else {
      getTransactionsByDateRange(userId, startDate, endDate);
    }
    break;
    
  default:
    console.log(`
Usage: node query.js <command> [userId] [options]

Commands:
  users                    - List all users
  transactions [userId]    - Get all transactions for a user
  total [userId]           - Get total spending for a user
  categories [userId]      - Get spending breakdown by category
  recent [userId] [limit]   - Get recent transactions (default: 10)
  range [userId] [start] [end] - Get transactions in date range

Examples:
  node query.js users
  node query.js transactions test-user-123
  node query.js total test-user-123
  node query.js categories test-user-123
  node query.js recent test-user-123 5
  node query.js range test-user-123 2025-12-01 2025-12-31
    `);
}

