package com.tasksetter.infrastructure.email;

import com.tasksetter.config.AppProperties;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

@Configuration
class EmailConfig {

    /** Long because the first TLS handshake after a cold start takes many seconds on a 0.1 CPU host. */
    private static final Duration TIMEOUT = Duration.ofSeconds(30);

    @Bean
    EmailSender emailSender(AppProperties properties, RestClient.Builder builder) {
        if (StringUtils.hasText(properties.mailjetApiKey()) && StringUtils.hasText(properties.mailjetSecretKey())) {
            var requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(TIMEOUT).build());
            requests.setReadTimeout(TIMEOUT);
            RestClient client = builder
                    .baseUrl("https://api.mailjet.com")
                    .requestFactory(requests)
                    .defaultHeaders(headers ->
                            headers.setBasicAuth(properties.mailjetApiKey(), properties.mailjetSecretKey()))
                    .build();
            return new MailjetEmailSender(client, properties);
        }
        if ("production".equals(properties.environment()) && !properties.allowConsoleEmail()) {
            throw new IllegalStateException(
                    "MAILJET_API_KEY and MAILJET_SECRET_KEY are required in production");
        }
        return new ConsoleEmailSender();
    }
}
