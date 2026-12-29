package com.tasksetter.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class DataSourceConfig {

    /** Small and idle-friendly: Node shares the connection limit, and the database bills per query. */
    @Bean
    HikariDataSource dataSource(AppProperties properties) {
        DatabaseUrl url = DatabaseUrl.parse(properties.databaseUrl());
        HikariDataSource dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(url.jdbcUrl());
        dataSource.setUsername(url.username());
        dataSource.setPassword(url.password());
        dataSource.setMaximumPoolSize(5);
        dataSource.setMinimumIdle(0);
        return dataSource;
    }
}
