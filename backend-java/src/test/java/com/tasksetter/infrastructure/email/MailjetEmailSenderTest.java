package com.tasksetter.infrastructure.email;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.tasksetter.config.AppProperties;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class MailjetEmailSenderTest {

    @Test
    void sendsMailjetFieldNamesAndEscapesNamesInHtmlOnly() {
        AppProperties properties = mock(AppProperties.class);
        when(properties.mailjetFromEmail()).thenReturn("from@x.co");
        when(properties.mailjetFromName()).thenReturn("TaskFlow");
        RestClient.Builder builder = RestClient.builder().baseUrl("https://mailjet.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        String message = "$.Messages[0].";
        server.expect(requestTo("https://mailjet.test/v3.1/send"))
                .andExpect(jsonPath(message + "From.Email").value("from@x.co"))
                .andExpect(jsonPath(message + "To[0].Email").value("bob@x.co"))
                .andExpect(jsonPath(message + "To[0].Name").doesNotExist())
                .andExpect(jsonPath(message + "Subject").value("<b>Ann</b> invited you to 100% on TaskFlow"))
                .andExpect(jsonPath(message + "TextPart", containsString("<b>Ann</b> invited you")))
                .andExpect(jsonPath(message + "TextPart", containsString("Tue, 05 Jan 2027 07:00:00 GMT")))
                .andExpect(jsonPath(message + "HTMLPart", containsString("&lt;b&gt;Ann&lt;/b&gt;")))
                .andExpect(jsonPath(message + "HTMLPart", not(containsString("<b>Ann</b>"))))
                .andExpect(jsonPath(message + "HTMLPart", containsString("href=\"https://app/x?token=1\"")))
                .andRespond(withSuccess());

        new MailjetEmailSender(builder.build(), properties).send(new EmailSender.ProjectInvite(
                "bob@x.co", "<b>Ann</b>", "Org", "100%", "editor", "https://app/x?token=1",
                Instant.parse("2027-01-05T07:00:00Z")));

        server.verify();
    }
}
