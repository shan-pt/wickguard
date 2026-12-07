/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/wickguard.json`.
 */
export type Wickguard = {
  "address": "FVkFqapnwVMSJaj8Jq3Xs5VsPcHbPoWtb9uVD4ecGXVP",
  "metadata": {
    "name": "wickguard",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Liquidation cover for perp traders, settled by Pyth prices on Solana"
  },
  "instructions": [
    {
      "name": "buyCover",
      "docs": [
        "Traders: buy cover against the price touching `line_price` within `duration_secs`."
      ],
      "discriminator": [
        43,
        59,
        234,
        123,
        199,
        21,
        0,
        167
      ],
      "accounts": [
        {
          "name": "buyer",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "priceUpdate",
          "docs": [
            "verified price); `pyth::read_price` also checks its owner, discriminator, full verification",
            "and feed id, and the price is checked for freshness and precision below."
          ],
          "address": "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "buyer"
              },
              {
                "kind": "arg",
                "path": "nonce"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "buyerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "linePrice",
          "type": "i64"
        },
        {
          "name": "payout",
          "type": "u64"
        },
        {
          "name": "durationSecs",
          "type": "u32"
        },
        {
          "name": "maxPremium",
          "type": "u64"
        }
      ]
    },
    {
      "name": "deposit",
      "docs": [
        "Underwriters: deposit test USDC, receive vault shares."
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "user",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "shareMint",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "userShares",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "expire",
      "docs": [
        "Anyone: close a cover that ended without a touch and release its locked payout."
      ],
      "discriminator": [
        243,
        83,
        205,
        58,
        57,
        201,
        247,
        146
      ],
      "accounts": [
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "cover.owner",
                "account": "cover"
              },
              {
                "kind": "account",
                "path": "cover.nonce",
                "account": "cover"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "faucet",
      "docs": [
        "Devnet only: get free test USDC."
      ],
      "discriminator": [
        0,
        98,
        59,
        30,
        144,
        142,
        113,
        12
      ],
      "accounts": [
        {
          "name": "user",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint",
          "writable": true
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initConfig",
      "docs": [
        "Create the vault (config, test-USDC mint, share mint, vault account)."
      ],
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  101,
                  115,
                  116,
                  95,
                  117,
                  115,
                  100,
                  99
                ]
              }
            ]
          }
        },
        {
          "name": "shareMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "riskParams"
            }
          }
        }
      ]
    },
    {
      "name": "trigger",
      "docs": [
        "Anyone: pay out a cover with a Pyth price from its window at or below the line."
      ],
      "discriminator": [
        215,
        172,
        161,
        36,
        115,
        157,
        116,
        147
      ],
      "accounts": [
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "cover",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  118,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "cover.owner",
                "account": "cover"
              },
              {
                "kind": "account",
                "path": "cover.nonce",
                "account": "cover"
              }
            ]
          }
        },
        {
          "name": "priceUpdate",
          "docs": [
            "verification, feed id); its publish time must fall inside the cover window."
          ]
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "updateConfig",
      "docs": [
        "Admin only: change the risk settings."
      ],
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "riskParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "Underwriters: burn shares, take back unlocked test USDC."
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "user",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "shareMint",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "userShares",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "cover",
      "discriminator": [
        104,
        157,
        160,
        193,
        104,
        133,
        228,
        74
      ]
    }
  ],
  "events": [
    {
      "name": "coverBought",
      "discriminator": [
        128,
        196,
        83,
        24,
        47,
        194,
        179,
        102
      ]
    },
    {
      "name": "coverExpired",
      "discriminator": [
        101,
        92,
        167,
        38,
        207,
        146,
        213,
        145
      ]
    },
    {
      "name": "coverTriggered",
      "discriminator": [
        27,
        40,
        164,
        172,
        92,
        169,
        3,
        13
      ]
    },
    {
      "name": "deposited",
      "discriminator": [
        111,
        141,
        26,
        45,
        161,
        35,
        100,
        57
      ]
    },
    {
      "name": "paramsUpdated",
      "discriminator": [
        2,
        163,
        138,
        99,
        135,
        11,
        136,
        169
      ]
    },
    {
      "name": "vaultInitialized",
      "discriminator": [
        180,
        43,
        207,
        2,
        18,
        71,
        3,
        75
      ]
    },
    {
      "name": "withdrawn",
      "discriminator": [
        20,
        89,
        223,
        198,
        194,
        124,
        219,
        13
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Only the admin can do this"
    },
    {
      "code": 6001,
      "name": "paused",
      "msg": "New covers are paused"
    },
    {
      "code": 6002,
      "name": "invalidParams",
      "msg": "Risk parameters are out of range"
    },
    {
      "code": 6003,
      "name": "zeroAmount",
      "msg": "Amount must be above zero"
    },
    {
      "code": 6004,
      "name": "amountTooSmall",
      "msg": "Amount is too small"
    },
    {
      "code": 6005,
      "name": "faucetLimit",
      "msg": "The faucet gives at most 1,000 test USDC per call"
    },
    {
      "code": 6006,
      "name": "invalidOracleAccount",
      "msg": "Not a valid Pyth price update account"
    },
    {
      "code": 6007,
      "name": "oracleNotFullyVerified",
      "msg": "The Pyth price update is not fully verified"
    },
    {
      "code": 6008,
      "name": "wrongPriceFeed",
      "msg": "The price update is for a different price feed"
    },
    {
      "code": 6009,
      "name": "invalidOraclePrice",
      "msg": "The oracle price is invalid"
    },
    {
      "code": 6010,
      "name": "stalePrice",
      "msg": "The oracle price is too old"
    },
    {
      "code": 6011,
      "name": "priceTooUncertain",
      "msg": "The oracle price is too uncertain right now"
    },
    {
      "code": 6012,
      "name": "lineTooClose",
      "msg": "The line must be below the price by at least the minimum distance"
    },
    {
      "code": 6013,
      "name": "invalidDuration",
      "msg": "Cover length is out of range"
    },
    {
      "code": 6014,
      "name": "payoutTooLarge",
      "msg": "Payout is above the per-cover limit"
    },
    {
      "code": 6015,
      "name": "coverTooLikely",
      "msg": "This cover is too likely to pay out to be sold"
    },
    {
      "code": 6016,
      "name": "premiumAboveMax",
      "msg": "Premium is above your maximum"
    },
    {
      "code": 6017,
      "name": "notEnoughLiquidity",
      "msg": "Not enough free money in the vault for this cover"
    },
    {
      "code": 6018,
      "name": "coverNotActive",
      "msg": "This cover is not active"
    },
    {
      "code": 6019,
      "name": "priceOutsideWindow",
      "msg": "The price is not from inside the cover window"
    },
    {
      "code": 6020,
      "name": "priceAboveLine",
      "msg": "The price did not touch the line"
    },
    {
      "code": 6021,
      "name": "exponentMismatch",
      "msg": "The price exponent changed"
    },
    {
      "code": 6022,
      "name": "tooEarlyToExpire",
      "msg": "Too early: the cover and its grace period have not ended"
    },
    {
      "code": 6023,
      "name": "withdrawTooLarge",
      "msg": "Not enough unlocked money in the vault"
    },
    {
      "code": 6024,
      "name": "mathOverflow",
      "msg": "Math overflow"
    },
    {
      "code": 6025,
      "name": "wrongPriceAccount",
      "msg": "Covers are sold only at the live Pyth SOL/USD price account"
    }
  ],
  "types": [
    {
      "name": "config",
      "docs": [
        "The single vault. PDA `[\"config\"]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "docs": [
              "Test USDC mint (PDA `[\"test_usdc\"]`, minted only by the faucet)."
            ],
            "type": "pubkey"
          },
          {
            "name": "shareMint",
            "docs": [
              "Underwriter share mint (PDA `[\"shares\"]`)."
            ],
            "type": "pubkey"
          },
          {
            "name": "vault",
            "docs": [
              "Token account holding the vault's test USDC (PDA `[\"vault\"]`)."
            ],
            "type": "pubkey"
          },
          {
            "name": "feedId",
            "docs": [
              "Pyth price feed this vault settles on (SOL/USD)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "params",
            "type": {
              "defined": {
                "name": "riskParams"
              }
            }
          },
          {
            "name": "totalLocked",
            "docs": [
              "Sum of payouts reserved for active covers."
            ],
            "type": "u64"
          },
          {
            "name": "totalPremiums",
            "type": "u64"
          },
          {
            "name": "totalPaid",
            "type": "u64"
          },
          {
            "name": "coversSold",
            "type": "u64"
          },
          {
            "name": "coversTriggered",
            "type": "u64"
          },
          {
            "name": "coversExpired",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "cover",
      "docs": [
        "One cover bought by a trader. PDA `[\"cover\", owner, nonce]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "id",
            "docs": [
              "Sequence number in the vault (for display)."
            ],
            "type": "u64"
          },
          {
            "name": "linePrice",
            "docs": [
              "The line: pays out if the oracle price is at or below it. Same units as the oracle price."
            ],
            "type": "i64"
          },
          {
            "name": "spotPrice",
            "docs": [
              "Oracle price when the cover was bought."
            ],
            "type": "i64"
          },
          {
            "name": "exponent",
            "docs": [
              "Oracle price exponent: real price = price × 10^exponent."
            ],
            "type": "i32"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "premium",
            "type": "u64"
          },
          {
            "name": "probabilityBps",
            "docs": [
              "Modelled chance of a payout at purchase, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "endTs",
            "type": "i64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "coverStatus"
              }
            }
          },
          {
            "name": "settledPrice",
            "type": "i64"
          },
          {
            "name": "settledPublishTime",
            "type": "i64"
          },
          {
            "name": "settledAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "coverBought",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "linePrice",
            "type": "i64"
          },
          {
            "name": "spotPrice",
            "type": "i64"
          },
          {
            "name": "exponent",
            "type": "i32"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "premium",
            "type": "u64"
          },
          {
            "name": "probabilityBps",
            "type": "u32"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "endTs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "coverExpired",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "coverStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "triggered"
          },
          {
            "name": "expired"
          }
        ]
      }
    },
    {
      "name": "coverTriggered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cover",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "price",
            "type": "i64"
          },
          {
            "name": "publishTime",
            "type": "i64"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "deposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "paramsUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "params",
            "type": {
              "defined": {
                "name": "riskParams"
              }
            }
          }
        ]
      }
    },
    {
      "name": "riskParams",
      "docs": [
        "Risk settings, chosen by the admin."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "sigmaBps",
            "docs": [
              "Yearly volatility used for pricing, in bps (8_000 = 80%)."
            ],
            "type": "u32"
          },
          {
            "name": "marginBps",
            "docs": [
              "Added on top of the modelled fair price, in bps (2_000 = +20%)."
            ],
            "type": "u32"
          },
          {
            "name": "feeBps",
            "docs": [
              "Flat fee as a share of the payout, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "minPremiumBps",
            "docs": [
              "Minimum premium as a share of the payout, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "maxProbabilityBps",
            "docs": [
              "Covers likelier than this are not sold, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "minDistanceBps",
            "docs": [
              "The line must be at least this far below the price, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "lagBufferBps",
            "docs": [
              "The oracle only updates after a large enough move or a heartbeat, so the market may already",
              "be this far below the oracle price. Covers are priced as if it is, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "maxPriceAgeSecs",
            "docs": [
              "Maximum age of the oracle price when buying, in seconds."
            ],
            "type": "u32"
          },
          {
            "name": "maxConfBps",
            "docs": [
              "Maximum oracle confidence interval as a share of the price, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "minDurationSecs",
            "type": "u32"
          },
          {
            "name": "maxDurationSecs",
            "type": "u32"
          },
          {
            "name": "maxPayout",
            "docs": [
              "Maximum payout of one cover, in token base units."
            ],
            "type": "u64"
          },
          {
            "name": "maxUtilizationBps",
            "docs": [
              "Locked payouts may use at most this share of the vault, in bps."
            ],
            "type": "u32"
          },
          {
            "name": "paused",
            "docs": [
              "When true, no new covers can be bought (everything else keeps working)."
            ],
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "vaultInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "config",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "shareMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "withdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "configSeed",
      "type": "bytes",
      "value": "[99, 111, 110, 102, 105, 103]"
    },
    {
      "name": "coverSeed",
      "type": "bytes",
      "value": "[99, 111, 118, 101, 114]"
    },
    {
      "name": "faucetMaxPerCall",
      "docs": [
        "The faucet gives at most 1,000 test USDC per call. Test money only: it has no value."
      ],
      "type": "u64",
      "value": "1000000000"
    },
    {
      "name": "settlementGraceSecs",
      "docs": [
        "After a cover ends, a price proof from inside its window can still trigger it during this time."
      ],
      "type": "i64",
      "value": "300"
    },
    {
      "name": "shareMintSeed",
      "type": "bytes",
      "value": "[115, 104, 97, 114, 101, 115]"
    },
    {
      "name": "testUsdcSeed",
      "type": "bytes",
      "value": "[116, 101, 115, 116, 95, 117, 115, 100, 99]"
    },
    {
      "name": "tokenDecimals",
      "docs": [
        "Test USDC and vault shares both use 6 decimals, like USDC."
      ],
      "type": "u8",
      "value": "6"
    },
    {
      "name": "triggerMaxConfBps",
      "docs": [
        "A price can trigger a cover only if its confidence band is at most 2% of the price, so a broken",
        "price cannot cause a payout. Fixed in the program (not an admin setting), so the terms of a",
        "cover cannot change after it is sold."
      ],
      "type": "u64",
      "value": "200"
    },
    {
      "name": "vaultSeed",
      "type": "bytes",
      "value": "[118, 97, 117, 108, 116]"
    }
  ]
};
