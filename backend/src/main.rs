use in_between_api::{Config, connect, router};
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .json()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "in_between_api=info".into()),
        )
        .init();
    let config = Config::from_env()?;
    let address = config.bind.clone();
    let state = connect(config).await?;
    let mailer = in_between_api::mailing::spawn_worker(state.clone());
    let publisher = in_between_api::drafts::spawn_worker(state.clone());
    let worker = in_between_api::notifications::spawn_worker(state.clone());
    let listener = tokio::net::TcpListener::bind(&address).await?;
    tracing::info!(%address,"API ready");
    axum::serve(listener, router(state))
        .with_graceful_shutdown(shutdown())
        .await?;
    mailer.abort();
    worker.abort();
    publisher.abort();
    Ok(())
}
async fn shutdown() {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("SIGTERM");
        tokio::select! {_=tokio::signal::ctrl_c()=>{},_=term.recv()=>{}}
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
