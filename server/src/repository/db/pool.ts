import mysql from "mysql2/promise";

/**
 * MySQL 连接池单例。连接参数从环境变量读取，不写进代码库。
 *   DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME
 */
let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
    if (!pool) {
        pool = mysql.createPool({
            host: process.env.DB_HOST ?? "127.0.0.1",
            port: Number(process.env.DB_PORT ?? 3306),
            user: process.env.DB_USER ?? "root",
            password: process.env.DB_PASSWORD ?? "",
            database: process.env.DB_NAME ?? "zijiang",
            waitForConnections: true,
            connectionLimit: 10,
            charset: "utf8mb4",
            namedPlaceholders: true,
        });
    }
    return pool;
}

/** 事务包裹执行：回调内拿到连接，提交或回滚 */
export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
    const conn = await getPool().getConnection();
    try {
        await conn.beginTransaction();
        const result = await fn(conn);
        await conn.commit();
        return result;
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }
}
