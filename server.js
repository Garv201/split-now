const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const bodyParser = require("body-parser");
const path = require("path");

require("dotenv").config();

const app = express();

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static files
app.use(express.static(path.join(__dirname)));

// Serve the frontend
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// MySQL Connection
const db = mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASS || "Garv@1425",
  database: process.env.DB_NAME || "splitnow"
});

db.connect((err) => {
  if (err) {
    console.error("MySQL Connection Failed:", err.message);
    setTimeout(() => db.connect(), 2000);
  } else {
    console.log("✓ MySQL Connected!");
  }
});

// JWT Verification Middleware
const verifyToken = (req, res, next) => {
  const token = req.headers["authorization"]?.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      error: "No token provided"
    });
  }

  jwt.verify(token, "splitnow_secret", (err, decoded) => {
    if (err) {
      return res.status(403).json({
        error: "Invalid token"
      });
    }

    req.userId = decoded.userId;
    next();
  });
};

//
// Register User
//
app.post("/api/register", async (req, res) => {
  const { name, email, password, mobile } = req.body;

  try {
    const hashedPassword = await bcrypt.hash(password, 10);

    db.query(
      "INSERT INTO users (name, email, password, mobile) VALUES (?, ?, ?, ?)",
      [name, email, hashedPassword, mobile],
      (err, result) => {
        if (err) {
          return res.status(400).json({
            error: err.message
          });
        }

        const token = jwt.sign(
          { userId: result.insertId },
          "splitnow_secret"
        );

        res.json({
          token,
          user: {
            id: result.insertId,
            name,
            email
          }
        });
      }
    );
  } catch (error) {
    res.status(500).json({
      error: error.message
    });
  }
});

//
// Login User
//
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;

  db.query(
    "SELECT * FROM users WHERE email = ?",
    [email],
    async (err, results) => {
      if (err || results.length === 0) {
        return res.status(400).json({
          error: "Invalid credentials"
        });
      }

      const user = results[0];

      const isValid = await bcrypt.compare(
        password,
        user.password
      );

      if (!isValid) {
        return res.status(400).json({
          error: "Invalid credentials"
        });
      }

      const token = jwt.sign(
        { userId: user.id },
        "splitnow_secret"
      );

      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email
        }
      });
    }
  );
});

// Get User Groups
app.get("/api/groups", verifyToken, (req, res) => {
  db.query(
    `
    SELECT g.*, u.name AS creator_name
    FROM \`groups\` g
    JOIN users u ON g.creator_id = u.id
    JOIN group_members gm ON g.id = gm.group_id
    WHERE gm.user_id = ?
    `,
    [req.userId],
    (err, results) => {
      if (err) {
        return res.status(400).json({
          error: err.message
        });
      }

      res.json(results);
    }
  );
});

// Get Group Detail
app.get("/api/groups/:groupId", verifyToken, (req, res) => {
  const { groupId } = req.params;

  db.query(
    "SELECT g.*, u.name AS creator_name FROM `groups` g JOIN users u ON g.creator_id = u.id WHERE g.id = ?",
    [groupId],
    (err, results) => {
      if (err || results.length === 0) {
        return res.status(404).json({
          error: "Group not found"
        });
      }

      const group = results[0];

      db.query(
        "SELECT u.id, u.name, u.email FROM users u JOIN group_members gm ON u.id = gm.user_id WHERE gm.group_id = ?",
        [groupId],
        (memberErr, members) => {
          if (memberErr) {
            return res.status(400).json({
              error: memberErr.message
            });
          }

          db.query(
            `
            SELECT e.*, u.name AS paid_by_name
            FROM expenses e
            JOIN users u ON e.paid_by = u.id
            WHERE e.group_id = ?
            `,
            [groupId],
            (expenseErr, expenses) => {
              if (expenseErr) {
                return res.status(400).json({
                  error: expenseErr.message
                });
              }

              res.json({
                ...group,
                members,
                expenses
              });
            }
          );
        }
      );
    }
  );
});

// Add member to group
app.post("/api/groups/:groupId/members", verifyToken, (req, res) => {
  const { groupId } = req.params;
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({
      error: "Member email is required"
    });
  }

  db.query(
    "SELECT * FROM users WHERE LOWER(email) = ?",
    [email.toLowerCase()],
    (userErr, userResults) => {
      if (userErr || userResults.length === 0) {
        return res.status(400).json({
          error: "No registered user found with that email"
        });
      }

      const member = userResults[0];

      db.query(
        "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
        [groupId, req.userId],
        (authErr, authResults) => {
          if (authErr) {
            return res.status(400).json({
              error: authErr.message
            });
          }

          if (authResults.length === 0) {
            return res.status(403).json({
              error: "You are not a member of this group"
            });
          }

          db.query(
            "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
            [groupId, member.id],
            (existsErr, existsResults) => {
              if (existsErr) {
                return res.status(400).json({
                  error: existsErr.message
                });
              }

              if (existsResults.length > 0) {
                return res.status(400).json({
                  error: "User is already a member of this group"
                });
              }

              db.query(
                "INSERT INTO group_members (group_id, user_id) VALUES (?, ?)",
                [groupId, member.id],
                (insertErr) => {
                  if (insertErr) {
                    return res.status(400).json({
                      error: insertErr.message
                    });
                  }

                  res.json({
                    id: member.id,
                    name: member.name,
                    email: member.email
                  });
                }
              );
            }
          );
        }
      );
    }
  );
});

//
// Create Group
//
app.post("/api/groups", verifyToken, (req, res) => {
  const { name, description, members } = req.body;

  db.query(
    "INSERT INTO `groups` (name, description, creator_id) VALUES (?, ?, ?)",
    [name, description, req.userId],
    (err, result) => {
      if (err) {
        return res.status(400).json({
          error: err.message
        });
      }

      const groupId = result.insertId;

      // Add creator
      db.query(
        "INSERT INTO group_members (group_id, user_id) VALUES (?, ?)",
        [groupId, req.userId]
      );

      // Add members
      if (members && Array.isArray(members)) {
        members.forEach((memberId) => {
          db.query(
            "INSERT INTO group_members (group_id, user_id) VALUES (?, ?)",
            [groupId, memberId]
          );
        });
      }

      res.json({
        id: groupId,
        name,
        description
      });
    }
  );
});

// Settle Group - clear all expense history
app.post("/api/groups/:groupId/settle", verifyToken, (req, res) => {
  const { groupId } = req.params;

  db.query(
    "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
    [groupId, req.userId],
    (memberErr, memberResults) => {
      if (memberErr) {
        return res.status(400).json({ error: memberErr.message });
      }

      if (memberResults.length === 0) {
        return res.status(403).json({ error: "You are not a member of this group" });
      }

      db.query(
        "DELETE FROM expenses WHERE group_id = ?",
        [groupId],
        (deleteErr) => {
          if (deleteErr) {
            return res.status(400).json({ error: deleteErr.message });
          }

          res.json({ success: true });
        }
      );
    }
  );
});

// Delete Group
app.delete("/api/groups/:groupId", verifyToken, (req, res) => {
  const { groupId } = req.params;

  db.query(
    "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
    [groupId, req.userId],
    (memberErr, memberResults) => {
      if (memberErr) {
        return res.status(400).json({ error: memberErr.message });
      }

      if (memberResults.length === 0) {
        return res.status(403).json({ error: "You are not a member of this group" });
      }

      db.query("DELETE FROM expenses WHERE group_id = ?", [groupId], (expensesErr) => {
        if (expensesErr) {
          return res.status(400).json({ error: expensesErr.message });
        }

        db.query("DELETE FROM group_members WHERE group_id = ?", [groupId], (membersErr) => {
          if (membersErr) {
            return res.status(400).json({ error: membersErr.message });
          }

          db.query("DELETE FROM `groups` WHERE id = ?", [groupId], (groupErr) => {
            if (groupErr) {
              return res.status(400).json({ error: groupErr.message });
            }

            res.json({ success: true });
          });
        });
      });
    }
  );
});

//
// Get Group Expenses
//
app.get("/api/expenses/:groupId", verifyToken, (req, res) => {
  const { groupId } = req.params;

  db.query(
    `
    SELECT e.*, u.name AS paid_by_name
    FROM expenses e
    JOIN users u ON e.paid_by = u.id
    WHERE e.group_id = ?
    `,
    [groupId],
    (err, results) => {
      if (err) {
        return res.status(400).json({
          error: err.message
        });
      }

      res.json(results);
    }
  );
});

//
// Create Expense
//
app.post("/api/expenses", verifyToken, (req, res) => {
  const {
    description,
    amount,
    group_id,
    paid_by,
    split_type,
    split_details
  } = req.body;

  if (!paid_by) {
    return res.status(400).json({
      error: "Paid by member is required"
    });
  }

  db.query(
    "SELECT * FROM group_members WHERE group_id = ? AND user_id = ?",
    [group_id, paid_by],
    (memberErr, memberResults) => {
      if (memberErr) {
        return res.status(400).json({
          error: memberErr.message
        });
      }

      if (memberResults.length === 0) {
        return res.status(403).json({
          error: "Selected payer is not a member of this group"
        });
      }

      db.query(
        `INSERT INTO expenses
        (description, amount, group_id, paid_by, split_type, split_details)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [
          description,
          amount,
          group_id,
          paid_by,
          split_type,
          JSON.stringify(split_details || {})
        ],
        (err, result) => {
          if (err) {
            return res.status(400).json({
              error: err.message
            });
          }

          res.json({
            id: result.insertId
          });
        }
      );
    }
  );
});

// Start Server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(
    `Server running on http://localhost:${PORT}`
  );
});