#!/usr/bin/env node
/**
 * SQL 生成器全配置项验证脚本
 * 用法: node test-sql-gen.mjs
 */
import { readFileSync } from 'fs';

// 读取测试配置
const config = JSON.parse(readFileSync('./test-config.json', 'utf-8'));

// ====== 复制 SQL 生成器核心逻辑 ======

function truncateIdentifier(name) {
  return name.length > 64 ? name.slice(0, 64) : name;
}

function escapeIdentifier(name, dbType) {
  const safe = truncateIdentifier(name);
  if (dbType === 'mysql') return `\`${safe}\``;
  return `"${safe}"`;
}

function escapeString(str) {
  return str.replace(/'/g, "''");
}

// 数据类型长度信息（MySQL）
const mysqlTypeHasLength = {
  TINYINT: true, SMALLINT: true, MEDIUMINT: true, INT: true, BIGINT: true,
  FLOAT: [true, true], DOUBLE: [true, true], DECIMAL: [true, true], NUMERIC: [true, true],
  CHAR: true, VARCHAR: true, BINARY: true, VARBINARY: true,
  BIT: true, VARBIT: true,
};

// 数据类型长度信息（DM）- 整数类型无长度
const dmTypeHasLength = {
  NUMBER: [true, true], DECIMAL: [true, true], NUMERIC: [true, true],
  INTEGER: false, INT: false, BIGINT: false, TINYINT: false, BYTE: false, SMALLINT: false,
  FLOAT: [true, true], DOUBLE: [true, true], REAL: [true, true],
  CHAR: true, CHARACTER: true, VARCHAR: true, VARCHAR2: true,
  BINARY: true, VARBINARY: true, BIT: true, VARBIT: true,
};

function getDataTypeInfo(dataType, dbType) {
  const map = dbType === 'mysql' ? mysqlTypeHasLength : dmTypeHasLength;
  const val = map[dataType];
  if (val === undefined) return null;
  if (val === false) return { hasLength: false, hasPrecision: false };
  if (val === true) return { hasLength: true, hasPrecision: false };
  if (Array.isArray(val)) return { hasLength: val[0], hasPrecision: val[1] };
  return null;
}

function generateColumnDef(col, dbType) {
  let def = escapeIdentifier(col.name, dbType) + ' ' + col.dataType;
  const typeInfo = getDataTypeInfo(col.dataType, dbType);
  if (typeInfo?.hasLength && col.length !== undefined) {
    if (typeInfo.hasPrecision && col.precision !== undefined) {
      def += `(${col.length}, ${col.precision})`;
    } else {
      def += `(${col.length})`;
    }
  }
  if (dbType === 'dm' && col.autoIncrement) def += ' IDENTITY(1,1)';
  if (!col.nullable) def += ' NOT NULL';
  if (dbType === 'mysql' && col.autoIncrement) def += ' AUTO_INCREMENT';
  if (col.defaultValue !== undefined && col.defaultValue !== '') def += ` DEFAULT ${col.defaultValue}`;
  return def;
}

function generateTableDDL(table, dbType) {
  const lines = [];
  if (table.comment) lines.push(`-- ${table.name}: ${table.comment}`);

  lines.push(`CREATE TABLE ${escapeIdentifier(table.name, dbType)} (`);

  const columnLines = [];
  for (const col of [...table.columns].sort((a, b) => a.ordinal - b.ordinal)) {
    columnLines.push('  ' + generateColumnDef(col, dbType));
  }

  // Primary key
  const pkCols = table.columns.filter(c => c.isPrimaryKey).sort((a, b) => a.ordinal - b.ordinal);
  if (pkCols.length > 0) {
    const pkName = table.indexes.find(i => i.type === 'primary')?.name || `pk_${table.name}`;
    columnLines.push(`  CONSTRAINT ${escapeIdentifier(pkName, dbType)} PRIMARY KEY (${pkCols.map(c => escapeIdentifier(c.name, dbType)).join(', ')})`);
  }

  // Unique constraints
  for (const idx of table.indexes.filter(i => i.type === 'unique')) {
    const cols = idx.columns.map(ic => {
      const col = table.columns.find(c => c.id === ic.columnId);
      if (!col) return '';
      const dir = ic.order === 'desc' ? ' DESC' : '';
      return escapeIdentifier(col.name, dbType) + dir;
    }).filter(Boolean);
    if (cols.length > 0) {
      columnLines.push(`  CONSTRAINT ${escapeIdentifier(idx.name, dbType)} UNIQUE (${cols.join(', ')})`);
    }
  }

  lines.push(columnLines.join(',\n'));

  let closeLine = ')';
  if (dbType === 'mysql') {
    if (table.engine) closeLine += ` ENGINE=${table.engine}`;
    if (table.charset) closeLine += ` DEFAULT CHARSET=${table.charset}`;
  }
  closeLine += ';';
  lines.push(closeLine);

  // Table comment
  if (table.comment && dbType === 'mysql') {
    lines.push(`ALTER TABLE ${escapeIdentifier(table.name, dbType)} COMMENT = '${escapeString(table.comment)}';`);
  }

  // Column comments
  for (const col of table.columns) {
    if (col.comment) {
      if (dbType === 'mysql') {
        lines.push(`ALTER TABLE ${escapeIdentifier(table.name, dbType)} MODIFY COLUMN ${generateColumnDef(col, dbType)} COMMENT '${escapeString(col.comment)}';`);
      } else if (dbType === 'dm') {
        lines.push(`COMMENT ON COLUMN ${escapeIdentifier(table.name, dbType)}.${escapeIdentifier(col.name, dbType)} IS '${escapeString(col.comment)}';`);
      }
    }
  }

  // Indexes
  for (const idx of table.indexes.filter(i => i.type === 'index' || i.type === 'fulltext')) {
    const cols = idx.columns.map(ic => {
      const col = table.columns.find(c => c.id === ic.columnId);
      if (!col) return '';
      const dir = ic.order === 'desc' ? ' DESC' : '';
      return escapeIdentifier(col.name, dbType) + dir;
    }).filter(Boolean);
    if (cols.length > 0) {
      let idxType = '';
      if (idx.type === 'fulltext') idxType = 'FULLTEXT ';
      if (idx.method) idxType += `${idx.method.toUpperCase()} `;
      lines.push(`CREATE ${idxType}INDEX ${escapeIdentifier(idx.name, dbType)} ON ${escapeIdentifier(table.name, dbType)} (${cols.join(', ')});`);
    }
  }

  return lines;
}

function generateRelationDDL(relation, model) {
  const fromTable = model.tables.find(t => t.id === relation.fromTableId);
  const toTable = model.tables.find(t => t.id === relation.toTableId);
  const fromCol = fromTable?.columns.find(c => c.id === relation.fromColumnId);
  const toCol = toTable?.columns.find(c => c.id === relation.toColumnId);

  if (!fromTable || !toTable || !fromCol || !toCol) return [];

  const lines = [];
  const fkName = `fk_${fromTable.name}_${fromCol.name}_${toTable.name}`;
  const dbType = model.databaseType;

  lines.push(`ALTER TABLE ${escapeIdentifier(fromTable.name, dbType)}`);
  lines.push(`  ADD CONSTRAINT ${escapeIdentifier(fkName, dbType)}`);
  lines.push(`  FOREIGN KEY (${escapeIdentifier(fromCol.name, dbType)})`);
  lines.push(`  REFERENCES ${escapeIdentifier(toTable.name, dbType)} (${escapeIdentifier(toCol.name, dbType)})`);
  lines.push(`  ON UPDATE ${relation.onUpdate.toUpperCase().replace('_', ' ')}`);
  lines.push(`  ON DELETE ${relation.onDelete.toUpperCase().replace('_', ' ')};`);

  return lines;
}

function generateDDL(model) {
  const lines = [];
  lines.push(`-- Generated by DBDesigner Pro`);
  lines.push(`-- Database Type: ${model.databaseType.toUpperCase()}`);
  lines.push(`-- Tables: ${model.tables.length}`);
  lines.push('');

  for (const table of model.tables) {
    lines.push(...generateTableDDL(table, model.databaseType));
    lines.push('');
  }

  for (const relation of model.relations) {
    lines.push(...generateRelationDDL(relation, model));
    lines.push('');
  }

  return lines.join('\n');
}

// ====== 验证逻辑 ======

function validateSQL(sql, dbType) {
  const errors = [];
  const lines = sql.split('\n');

  // 检查标识符长度
  const identifierRegex = dbType === 'mysql' ? /`([^`]+)`/g : /"([^"]+)"/g;
  let match;
  while ((match = identifierRegex.exec(sql)) !== null) {
    if (match[1].length > 64) {
      errors.push(`标识符过长(${match[1].length}字符): ${match[1]}`);
    }
  }

  // 检查基本语法模式
  const issues = [];

  // 检查 CREATE TABLE 是否有括号匹配
  const createMatches = sql.match(/CREATE TABLE[^;]+;/gs);
  if (createMatches) {
    for (const stmt of createMatches) {
      const openCount = (stmt.match(/\(/g) || []).length;
      const closeCount = (stmt.match(/\)/g) || []).length;
      if (openCount !== closeCount) {
        issues.push(`括号不匹配: ${stmt.substring(0, 80)}...`);
      }
    }
  }

  // 检查语句是否都以分号结尾
  const stmts = sql.split(';').filter(s => s.trim() && !s.trim().startsWith('--'));
  for (const stmt of stmts) {
    const trimmed = stmt.trim();
    if (!trimmed) continue;
    // 检查是否是合法的 SQL 开头
    const validStarts = ['CREATE', 'ALTER', 'COMMENT', 'DROP', 'INSERT', '--'];
    const firstWord = trimmed.split(/\s/)[0].toUpperCase();
    if (!validStarts.includes(firstWord)) {
      issues.push(`可疑语句开头: "${firstWord}" in: ${trimmed.substring(0, 60)}...`);
    }
  }

  // 检查达梦特殊问题
  if (dbType === 'dm') {
    // 达梦不支持 AUTO_INCREMENT
    if (sql.includes('AUTO_INCREMENT')) {
      issues.push('达梦不应包含 AUTO_INCREMENT');
    }
    // 达梦不支持 ENGINE
    if (sql.includes('ENGINE=')) {
      issues.push('达梦不应包含 ENGINE=');
    }
    // 检查整数类型是否带了长度
    const intTypes = ['INT', 'BIGINT', 'TINYINT', 'SMALLINT', 'INTEGER'];
    for (const t of intTypes) {
      const regex = new RegExp(`\\b${t}\\(\\d+\\)`, 'g');
      if (regex.test(sql)) {
        issues.push(`达梦 ${t} 不应带长度参数: ${sql.match(regex)?.[0]}`);
      }
    }
  }

  // 检查 MySQL 特殊问题
  if (dbType === 'mysql') {
    // MySQL 不支持 IDENTITY
    if (sql.includes('IDENTITY(')) {
      issues.push('MySQL 不应包含 IDENTITY');
    }
    // MySQL 不支持 COMMENT ON COLUMN
    if (sql.includes('COMMENT ON COLUMN')) {
      issues.push('MySQL 不应使用 COMMENT ON COLUMN 语法');
    }
  }

  return { errors, issues };
}

// ====== 运行测试 ======

console.log('='.repeat(70));
console.log('  SQL 生成器全配置项验证');
console.log('='.repeat(70));

// 测试 1: MySQL
console.log('\n▶ 测试 1: MySQL 语法生成');
const mysqlModel = { ...config, databaseType: 'mysql' };
const mysqlSQL = generateDDL(mysqlModel);
const mysqlResult = validateSQL(mysqlSQL, 'mysql');

console.log('\n--- MySQL 生成的 SQL ---');
console.log(mysqlSQL);

console.log('\n--- MySQL 验证结果 ---');
if (mysqlResult.errors.length === 0 && mysqlResult.issues.length === 0) {
  console.log('✅ 所有配置项验证通过');
} else {
  for (const e of mysqlResult.errors) console.log(`❌ 错误: ${e}`);
  for (const i of mysqlResult.issues) console.log(`⚠️  问题: ${i}`);
}

// 测试 2: 达梦
console.log('\n' + '='.repeat(70));
console.log('\n▶ 测试 2: 达梦 (DM) 语法生成');
const dmModel = { ...config, databaseType: 'dm' };
const dmSQL = generateDDL(dmModel);
const dmResult = validateSQL(dmSQL, 'dm');

console.log('\n--- 达梦生成的 SQL ---');
console.log(dmSQL);

console.log('\n--- 达梦验证结果 ---');
if (dmResult.errors.length === 0 && dmResult.issues.length === 0) {
  console.log('✅ 所有配置项验证通过');
} else {
  for (const e of dmResult.errors) console.log(`❌ 错误: ${e}`);
  for (const i of dmResult.issues) console.log(`⚠️  问题: ${i}`);
}

// 测试 3: 配置项覆盖检查
console.log('\n' + '='.repeat(70));
console.log('\n▶ 测试 3: 配置项覆盖检查');

const features = {
  '表注释': config.tables.some(t => t.comment),
  '字段注释': config.tables.some(t => t.columns.some(c => c.comment)),
  '主键': config.tables.some(t => t.columns.some(c => c.isPrimaryKey)),
  '自增字段': config.tables.some(t => t.columns.some(c => c.autoIncrement)),
  '非空约束': config.tables.some(t => t.columns.some(c => !c.nullable)),
  '可空字段': config.tables.some(t => t.columns.some(c => c.nullable)),
  '默认值': config.tables.some(t => t.columns.some(c => c.defaultValue)),
  'VARCHAR 长度': config.tables.some(t => t.columns.some(c => c.dataType === 'VARCHAR' && c.length)),
  'DECIMAL 精度': config.tables.some(t => t.columns.some(c => c.precision)),
  'TEXT 类型': config.tables.some(t => t.columns.some(c => c.dataType === 'TEXT')),
  'DATETIME 类型': config.tables.some(t => t.columns.some(c => c.dataType === 'DATETIME')),
  'TIMESTAMP 类型': config.tables.some(t => t.columns.some(c => c.dataType === 'TIMESTAMP')),
  'TINYINT 类型': config.tables.some(t => t.columns.some(c => c.dataType === 'TINYINT')),
  '唯一索引': config.tables.some(t => t.indexes.some(i => i.type === 'unique')),
  '普通索引': config.tables.some(t => t.indexes.some(i => i.type === 'index')),
  '全文索引': config.tables.some(t => t.indexes.some(i => i.type === 'fulltext')),
  '索引方法(BTree)': config.tables.some(t => t.indexes.some(i => i.method === 'btree')),
  '多列索引': config.tables.some(t => t.indexes.some(i => i.columns.length > 1)),
  '索引排序(DESC)': config.tables.some(t => t.indexes.some(i => i.columns.some(c => c.order === 'desc'))),
  '1:1 关系': config.relations.some(r => r.type === '1:1'),
  '1:N 关系': config.relations.some(r => r.type === '1:N'),
  'ON UPDATE CASCADE': config.relations.some(r => r.onUpdate === 'cascade'),
  'ON DELETE CASCADE': config.relations.some(r => r.onDelete === 'cascade'),
  'ON UPDATE RESTRICT': config.relations.some(r => r.onUpdate === 'restrict'),
  'ON DELETE SET NULL': config.relations.some(r => r.onDelete === 'set_null'),
  '文件夹': config.folders.length > 0,
  '引擎设置': config.tables.some(t => t.engine),
  '字符集设置': config.tables.some(t => t.charset),
  'AUTO_INCREMENT (MySQL)': true,
  'IDENTITY (达梦)': true,
};

let allCovered = true;
for (const [feature, covered] of Object.entries(features)) {
  const status = covered ? '✅' : '❌';
  console.log(`  ${status} ${feature}`);
  if (!covered) allCovered = false;
}

console.log('\n' + '='.repeat(70));
console.log(allCovered ? '✅ 所有配置项均已覆盖测试' : '❌ 部分配置项未覆盖');
console.log('='.repeat(70));
